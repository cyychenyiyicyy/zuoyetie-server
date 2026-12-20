import { randomId, shanghaiTodayKey } from './db.mjs';

export const MAX_BOARD_BYTES = Math.max(8, Math.min(256, Number.parseInt(process.env.BOARD_MAX_MIB, 10) || 64)) * 1024 * 1024;
export const BUILTIN_SUBJECTS = 'chinese math english physics chemistry biology politics history geography other'.split(' ');

const isObject = (v) => v && typeof v === 'object' && !Array.isArray(v);
const hasOnlyFields = (obj, allowed) => isObject(obj) && Object.keys(obj).every((k) => allowed.includes(k));
export const isValidDayKey = (s) =>
  typeof s === 'string' &&
  /^\d{4}-\d\d-\d\d$/.test(s) &&
  Number.isFinite(Date.parse(s)) &&
  new Date(s).toISOString().startsWith(s);

const isValidSeatList = (v, maxSeat = 200) =>
  Array.isArray(v) &&
  v.length <= maxSeat &&
  v.every((n) => Number.isInteger(n) && n >= 1 && n <= maxSeat) &&
  new Set(v).size === v.length;

function httpError(status, message = 'Request failed') {
  return Object.assign(new Error(message), { status });
}

/**
 * H9 / H11 / H12 / M10: Strict validation for board AND checkin data.
 * Matches Desktop v1.9+ & v2.0 CheckinData.toJson() schema (`seatCount`, `excludedSeats`,
 * `days[date] = { leaveSeats, missing, registered? }`).
 */
export function validateBoard(board) {
  if (
    !hasOnlyFields(board, ['revision', 'subjects', 'archivedSubjects', 'days', 'checkin']) ||
    !Array.isArray(board.subjects) ||
    !Array.isArray(board.archivedSubjects) ||
    !isObject(board.days) ||
    !Number.isSafeInteger(board.revision)
  ) {
    throw httpError(400, 'Invalid board structure');
  }

  const ids = new Set(BUILTIN_SUBJECTS);
  for (const p of board.subjects) {
    if (
      !hasOnlyFields(p, ['id', 'name', 'short', 'icon', 'color']) ||
      typeof p.id !== 'string' ||
      (!ids.has(p.id) && !/^custom-[a-z0-9-]{1,60}$/.test(p.id)) ||
      typeof p.name !== 'string' ||
      !p.name.trim() ||
      [...p.name].length > 12 ||
      typeof p.short !== 'string' ||
      p.short.length > 16 ||
      !Number.isInteger(p.icon) ||
      !Number.isInteger(p.color)
    ) {
      throw httpError(400, 'Invalid subject profile');
    }
    ids.add(p.id);
  }

  if (board.archivedSubjects.some((id) => !ids.has(id))) {
    throw httpError(400, 'Invalid archived subject');
  }

  for (const [date, day] of Object.entries(board.days)) {
    if (!isValidDayKey(date) || !isObject(day)) throw httpError(400, 'Invalid day entry');
    for (const [id, list] of Object.entries(day)) {
      if (!ids.has(id) || !Array.isArray(list)) throw httpError(400, 'Invalid subject day list');
      const seen = new Set();
      for (const item of list) {
        if (
          !hasOnlyFields(item, ['id', 'book', 'detail', 'due', 'note', 'lessonTitle', 'ts', 'manual', 'source']) ||
          typeof item.id !== 'string' ||
          !item.id.trim() ||
          item.id.length > 128 ||
          seen.has(item.id) ||
          !Number.isSafeInteger(item.ts) ||
          typeof item.book !== 'string' ||
          !item.book.trim() ||
          Object.entries(item).some(([k, v]) =>
            k === 'ts'
              ? false
              : k === 'manual'
                ? typeof v !== 'boolean'
                : typeof v !== 'string' || v.length > 8192
          )
        ) {
          throw httpError(400, 'Invalid homework item');
        }
        seen.add(item.id);
      }
    }
  }

  // Strict checkin validation (supports `registered` from v1.9+ so H12 is fixed!)
  if (board.checkin !== undefined) {
    const c = board.checkin;
    if (
      !hasOnlyFields(c, ['seatCount', 'excludedSeats', 'days']) ||
      !Number.isInteger(c.seatCount) ||
      c.seatCount < 1 ||
      c.seatCount > 200 ||
      !isValidSeatList(c.excludedSeats, 200) ||
      !isObject(c.days)
    ) {
      throw httpError(400, 'Invalid checkin structure');
    }
    for (const [date, rec] of Object.entries(c.days)) {
      if (
        !isValidDayKey(date) ||
        !hasOnlyFields(rec, ['leaveSeats', 'missing', 'registered']) ||
        !isValidSeatList(rec.leaveSeats, 200) ||
        !isObject(rec.missing)
      ) {
        throw httpError(400, 'Invalid checkin day record');
      }
      for (const [itemId, seats] of Object.entries(rec.missing)) {
        if (typeof itemId !== 'string' || !itemId.trim() || itemId.length > 128 || !isValidSeatList(seats, 200)) {
          throw httpError(400, 'Invalid checkin missing seats');
        }
      }
      if (rec.registered !== undefined) {
        if (
          !Array.isArray(rec.registered) ||
          rec.registered.length > 500 ||
          rec.registered.some((id) => typeof id !== 'string' || !id.trim() || id.length > 128)
        ) {
          throw httpError(400, 'Invalid checkin registered list');
        }
      }
    }
  }
}

/**
 * M25: Sanitizes dirty legacy homework.json data on import and produces a clear report
 * of any skipped/repaired entries so upgrades never get stuck read-only!
 */
export function sanitizeBoardForImport(raw) {
  const warnings = [];
  if (!isObject(raw)) {
    return {
      board: { revision: 0, subjects: [], archivedSubjects: [], days: {} },
      warnings: ['源数据不是有效 JSON 对象，已初始化为空看板'],
    };
  }
  const ids = new Set(BUILTIN_SUBJECTS);
  const subjects = [];
  if (Array.isArray(raw.subjects)) {
    for (const p of raw.subjects) {
      if (
        isObject(p) &&
        typeof p.id === 'string' &&
        (ids.has(p.id) || /^custom-[a-z0-9-]{1,60}$/.test(p.id)) &&
        typeof p.name === 'string' &&
        p.name.trim()
      ) {
        subjects.push({
          id: p.id,
          name: [...p.name.trim()].slice(0, 12).join(''),
          short: typeof p.short === 'string' ? p.short.slice(0, 16) : '',
          icon: Number.isInteger(p.icon) ? p.icon : 0,
          color: Number.isInteger(p.color) ? p.color : 0,
        });
        ids.add(p.id);
      } else {
        warnings.push('忽略了 1 条格式异常的科目配置');
      }
    }
  }
  const archivedSubjects = Array.isArray(raw.archivedSubjects)
    ? [...new Set(raw.archivedSubjects.filter((id) => typeof id === 'string' && ids.has(id)))]
    : [];

  const days = {};
  if (isObject(raw.days)) {
    for (const [date, day] of Object.entries(raw.days)) {
      if (!isValidDayKey(date) || !isObject(day)) {
        warnings.push(`跳过非法日期键 ${date}`);
        continue;
      }
      const cleanDay = {};
      for (const [sid, list] of Object.entries(day)) {
        if (!ids.has(sid) || !Array.isArray(list)) continue;
        const seen = new Set();
        const cleanList = [];
        for (const item of list) {
          if (!isObject(item) || typeof item.book !== 'string' || !item.book.trim()) {
            warnings.push(`跳过 ${date}/${sid} 中无效作业条目`);
            continue;
          }
          const id = typeof item.id === 'string' && item.id.trim() ? item.id.trim().slice(0, 128) : randomId('hw');
          if (seen.has(id)) continue;
          seen.add(id);
          cleanList.push({
            id,
            book: item.book.trim().slice(0, 8192),
            detail: typeof item.detail === 'string' ? item.detail.slice(0, 8192) : '',
            due: typeof item.due === 'string' ? item.due.slice(0, 8192) : '',
            note: typeof item.note === 'string' ? item.note.slice(0, 8192) : '',
            ...(typeof item.lessonTitle === 'string' && item.lessonTitle ? { lessonTitle: item.lessonTitle.slice(0, 8192) } : {}),
            ts: Number.isSafeInteger(item.ts) ? item.ts : Date.now(),
            ...(typeof item.manual === 'boolean' ? { manual: item.manual } : {}),
            ...(typeof item.source === 'string' && item.source ? { source: item.source.slice(0, 256) } : {}),
          });
        }
        if (cleanList.length) cleanDay[sid] = cleanList;
      }
      if (Object.keys(cleanDay).length) days[date] = cleanDay;
    }
  }

  let checkin;
  if (isObject(raw.checkin)) {
    const sc = Number.isInteger(raw.checkin.seatCount)
      ? Math.max(1, Math.min(200, raw.checkin.seatCount))
      : 50;
    const cleanSeats = (arr) =>
      Array.isArray(arr)
        ? [...new Set(arr.map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 200))].sort((a, b) => a - b)
        : [];
    const cDays = {};
    if (isObject(raw.checkin.days)) {
      for (const [dk, rec] of Object.entries(raw.checkin.days)) {
        if (!isValidDayKey(dk) || !isObject(rec)) continue;
        const rawMissing = isObject(rec.missing) ? rec.missing : isObject(rec.missingByItem) ? rec.missingByItem : {};
        const missing = {};
        for (const [k, v] of Object.entries(rawMissing)) {
          if (typeof k === 'string' && k.trim() && k.length <= 128) {
            const seats = cleanSeats(v);
            if (seats.length) missing[k.trim()] = seats;
          }
        }
        const rawReg = Array.isArray(rec.registered)
          ? rec.registered
          : Array.isArray(rec.registeredItems)
            ? rec.registeredItems
            : [];
        const registered = [...new Set(rawReg.filter((s) => typeof s === 'string' && s.trim()).map((s) => s.trim().slice(0, 128)))];
        cDays[dk] = {
          leaveSeats: cleanSeats(rec.leaveSeats),
          missing,
          ...(registered.length ? { registered } : {}),
        };
      }
    }
    checkin = { seatCount: sc, excludedSeats: cleanSeats(raw.checkin.excludedSeats), days: cDays };
  }

  const board = {
    revision: Number.isSafeInteger(raw.revision) ? raw.revision : 0,
    subjects,
    archivedSubjects,
    days,
    ...(checkin ? { checkin } : {}),
  };
  validateBoard(board);
  return { board, warnings };
}

/**
 * H8: Privacy-safe projection for unauthenticated parent/public links:
 * - Only returns recent N days (default 7 days around Asia/Shanghai today)
 * - Strips `checkin` completely (NO student leave/missing seat numbers!)
 * - Strips `note` field (NO private teacher notes!)
 */
export function projectPublicBoard(board, { recentDays = 7 } = {}) {
  const today = shanghaiTodayKey();
  const todayMs = Date.parse(today + 'T00:00:00Z');
  const windowMs = (Math.max(1, Math.min(30, recentDays)) - 1) * 24 * 3600 * 1000;
  const minMs = todayMs - windowMs;
  const maxMs = todayMs;

  const filteredDays = {};
  for (const [dk, dayMap] of Object.entries(board.days || {})) {
    const ms = Date.parse(dk + 'T00:00:00Z');
    if (!Number.isFinite(ms) || ms < minMs || ms > maxMs) continue;
    const cleanDay = {};
    for (const [sid, list] of Object.entries(dayMap || {})) {
      if (!Array.isArray(list)) continue;
      cleanDay[sid] = list.map((it) => ({
        id: it.id,
        book: it.book || '',
        detail: it.detail || '',
        due: it.due || '',
        ...(it.lessonTitle ? { lessonTitle: it.lessonTitle } : {}),
        ts: it.ts || 0,
      }));
    }
    if (Object.keys(cleanDay).length) filteredDays[dk] = cleanDay;
  }

  return {
    revision: board.revision || 0,
    subjects: board.subjects || [],
    archivedSubjects: board.archivedSubjects || [],
    days: filteredDays,
    publicWindowDays: recentDays,
  };
}

export function createHomeworkService(store, events) {
  const { db } = store;
  const boardCache = new Map(); // classId -> { revision, board, serialized }

  function loadClassRow(classIdOrSlug) {
    return db
      .prepare('SELECT * FROM classes WHERE (id = ? OR slug = ?) AND archived = 0')
      .get(classIdOrSlug, classIdOrSlug);
  }

  function getBoard(classId) {
    const cached = boardCache.get(classId);
    if (cached) return cached;
    const row = db.prepare('SELECT id, revision, board_json FROM classes WHERE id = ?').get(classId);
    if (!row) throw httpError(404, 'Class not found');
    const board = JSON.parse(row.board_json);
    board.revision = row.revision;
    const entry = { revision: row.revision, board, serialized: JSON.stringify(board) };
    boardCache.set(classId, entry);
    return entry;
  }

  function invalidate(classId) {
    if (classId) boardCache.delete(classId);
    else boardCache.clear();
  }

  function commitBoard(classId, nextBoard, { expectRevision = null } = {}) {
    validateBoard(nextBoard);
    const current = getBoard(classId);
    if (expectRevision !== null && nextBoard.revision !== current.revision) {
      throw httpError(409, 'Revision conflict');
    }
    const updated = { ...nextBoard, revision: current.revision + 1 };
    const serialized = JSON.stringify(updated);
    if (Buffer.byteLength(serialized) > MAX_BOARD_BYTES) {
      throw httpError(413, '班级数据超过容量限制，请归档历史或调整 BOARD_MAX_MIB，原数据仍保留');
    }
    const now = Date.now();
    const info = db
      .prepare('UPDATE classes SET revision = ?, board_json = ?, updated_at = ? WHERE id = ? AND revision = ?')
      .run(updated.revision, serialized, now, classId, current.revision);
    if (info.changes === 0) {
      boardCache.delete(classId);
      throw httpError(409, 'Concurrent revision conflict');
    }
    const entry = { revision: updated.revision, board: updated, serialized };
    boardCache.set(classId, entry);
    events.notifyHomeworkChanged(classId, updated.revision);
    return entry;
  }

  function appendItem(classId, { date, subject, item }) {
    const current = getBoard(classId).board;
    const validSubjects = [...BUILTIN_SUBJECTS, ...current.subjects.map((s) => s.id)];
    if (!isValidDayKey(date) || typeof subject !== 'string' || !validSubjects.includes(subject) || !isObject(item)) {
      throw httpError(400, 'Invalid item payload');
    }
    const next = structuredClone(current);
    const list = ((next.days[date] ??= {})[subject] ??= []);
    const same = list.find((v) => v.id === item.id);
    if (same && JSON.stringify(same) !== JSON.stringify(item)) {
      throw httpError(409, 'Item ID conflict');
    }
    if (!same) {
      list.push(item);
      return commitBoard(classId, next, { expectRevision: current.revision });
    }
    return getBoard(classId);
  }

  // M19: Archive historical days older than `beforeDate` into archived_boards so active JSON never hits 8MiB
  function archiveOldDays(classId, { beforeDate, label = '' }) {
    if (!isValidDayKey(beforeDate)) throw httpError(400, '请提供有效的截止日期 YYYY-MM-DD');
    const current = getBoard(classId).board;
    const archivedDays = {};
    const keptDays = {};
    const dates = Object.keys(current.days || {}).sort();
    for (const dk of dates) {
      if (dk < beforeDate) archivedDays[dk] = current.days[dk];
      else keptDays[dk] = current.days[dk];
    }
    const archivedDateKeys = [...new Set([...Object.keys(archivedDays),...Object.keys(current.checkin?.days || {}).filter(d=>d < beforeDate)])].sort();
    if (archivedDateKeys.length === 0) {
      return { ok: true, archivedDaysCount: 0, message: `${beforeDate} 之前没有可归档的历史记录` };
    }

    const archivedCheckinDays = {};
    const keptCheckinDays = {};
    if (current.checkin && isObject(current.checkin.days)) {
      for (const [dk, rec] of Object.entries(current.checkin.days)) {
        if (dk < beforeDate) archivedCheckinDays[dk] = rec;
        else keptCheckinDays[dk] = rec;
      }
    }

    const archivePayload = {
      subjects: current.subjects, archivedSubjects: current.archivedSubjects || [],
      days: archivedDays,
      ...(current.checkin ? { checkin: { ...current.checkin, days: archivedCheckinDays } } : {}),
    };
    const arcId = randomId('arc');
    const finalLabel = label.trim() || `${archivedDateKeys[0]} 至 ${archivedDateKeys[archivedDateKeys.length - 1]}`;
    db.prepare(
      `INSERT INTO archived_boards (id, class_id, label, from_date, to_date, days_count, board_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      arcId,
      classId,
      finalLabel,
      archivedDateKeys[0],
      archivedDateKeys[archivedDateKeys.length - 1],
      archivedDateKeys.length,
      JSON.stringify(archivePayload),
      Date.now()
    );

    const nextBoard = {
      ...current,
      days: keptDays,
      ...(current.checkin ? { checkin: { ...current.checkin, days: keptCheckinDays } } : {}),
    };
    commitBoard(classId, nextBoard, { expectRevision: current.revision });
    return {
      ok: true,
      archiveId: arcId,
      label: finalLabel,
      archivedDaysCount: archivedDateKeys.length,
      remainingDaysCount: Object.keys(keptDays).length,
    };
  }

  function readArchive(classId, id) {
    const row = db.prepare('SELECT board_json FROM archived_boards WHERE class_id=? AND id=?').get(classId, id);
    if (!row) throw httpError(404, '归档不存在');
    return JSON.parse(row.board_json);
  }

  function restoreArchive(classId, id) {
    const archive = readArchive(classId, id);
    const current = structuredClone(getBoard(classId).board);
    const merge = (target, source) => {
      for (const [date, value] of Object.entries(source || {})) {
        if (Object.hasOwn(target, date) && JSON.stringify(target[date]) !== JSON.stringify(value))
          throw httpError(409, date + ' 已有不同记录，未覆盖，请先导出核对');
        target[date] = value;
      }
    };
    merge(current.days, archive.days);
    if (archive.checkin) {
      current.checkin ??= { ...archive.checkin, days: {} };
      merge(current.checkin.days ??= {}, archive.checkin.days);
    }
    current.archivedSubjects = [...new Set([...(current.archivedSubjects || []), ...(archive.archivedSubjects || []).filter(id=>!current.subjects.some(x=>x.id===id))])];
    for (const subject of archive.subjects || []) {
      if (!current.subjects.some(x => x.id === subject.id)) current.subjects.push(subject);
    }
    return { ok: true, revision: commitBoard(classId, current, {expectRevision:current.revision}).revision };
  }

  function listArchives(classId) {
    return db
      .prepare('SELECT id, class_id, label, from_date, to_date, days_count, created_at FROM archived_boards WHERE class_id = ? ORDER BY created_at DESC')
      .all(classId)
      .map((r) => ({
        id: r.id,
        classId: r.class_id,
        label: r.label,
        fromDate: r.from_date,
        toDate: r.to_date,
        daysCount: r.days_count,
        createdAt: r.created_at,
      }));
  }

  function countTodayHomework(classId, dateKey = shanghaiTodayKey()) {
    try {
      const { board } = getBoard(classId);
      const day = board.days?.[dateKey];
      if (!day || typeof day !== 'object') return 0;
      let n = 0;
      for (const list of Object.values(day)) {
        if (Array.isArray(list)) n += list.length;
      }
      return n;
    } catch {
      return 0;
    }
  }

  return {
    loadClassRow,
    getBoard,
    invalidate,
    commitBoard,
    appendItem,
    archiveOldDays, readArchive, restoreArchive,
    listArchives,
    countTodayHomework,
  };
}
