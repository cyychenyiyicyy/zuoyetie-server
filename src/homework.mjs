const MAX_BOARD_BYTES = 8 * 1024 * 1024;
export const BUILTIN_SUBJECTS = 'chinese math english physics chemistry biology politics history geography other'.split(' ');

const isObject = (v) => v && typeof v === 'object' && !Array.isArray(v);
const hasOnlyFields = (obj, allowed) => isObject(obj) && Object.keys(obj).every((k) => allowed.includes(k));
export const isValidDayKey = (s) =>
  typeof s === 'string' &&
  /^\d{4}-\d\d-\d\d$/.test(s) &&
  Number.isFinite(Date.parse(s)) &&
  new Date(s).toISOString().startsWith(s);

function httpError(status, message = 'Request failed') {
  return Object.assign(new Error(message), { status });
}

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

  // Validate optional checkin structure
  if (board.checkin !== undefined) {
    if (!isObject(board.checkin)) throw httpError(400, 'Invalid checkin object');
    if (board.checkin.seatConfig !== undefined && !isObject(board.checkin.seatConfig)) {
      throw httpError(400, 'Invalid checkin seatConfig');
    }
    if (board.checkin.days !== undefined && !isObject(board.checkin.days)) {
      throw httpError(400, 'Invalid checkin days');
    }
  }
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
    boardCache.delete(classId);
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
      throw httpError(413, 'Board exceeds 8 MiB limit');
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

  function countTodayHomework(classId, dateKey) {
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
    countTodayHomework,
  };
}
