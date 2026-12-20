/**
 * M7: Dedicated SSE event hub with isolated device pool vs public pool + per-IP caps.
 * Public traffic can NEVER exhaust classroom device connections.
 */
export function createEventHub() {
  const deviceClients = new Map(); // deviceId -> Set<{ res, classId }>
  const classWebClients = new Map(); // classId -> Set<{ res, ip }>
  const publicIpCounts = new Map(); // ip -> count
  const legacyWaiters = new Map(); // classId -> Set<() => void>

  let deviceStreamCount = 0;
  let publicStreamCount = 0;
  const MAX_DEVICE_STREAMS = 1500;
  const MAX_PUBLIC_STREAMS = 500;
  const MAX_PUBLIC_PER_IP = 8;

  function writeSse(res, event, data) {
    if (res.destroyed || res.writableEnded) return false;
    try {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      return true;
    } catch {
      return false;
    }
  }

  function attachDeviceStream(req, res, { deviceId, classId }) {
    if (deviceStreamCount >= MAX_DEVICE_STREAMS) {
      res.writeHead(503, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Device event stream pool full' }));
      return;
    }
    res.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    });
    res.flushHeaders?.();
    writeSse(res, 'connected', { deviceId, classId, serverTime: Date.now() });

    const entry = { res, classId: classId || '' };
    let bucket = deviceClients.get(deviceId);
    if (!bucket) {
      bucket = new Set();
      deviceClients.set(deviceId, bucket);
    }
    bucket.add(entry);
    deviceStreamCount++;

    const ping = setInterval(() => {
      if (!writeSse(res, 'ping', { serverTime: Date.now() })) cleanup();
    }, 25000);
    ping.unref?.();

    const cleanup = () => {
      clearInterval(ping);
      if (bucket.delete(entry)) deviceStreamCount = Math.max(0, deviceStreamCount - 1);
      if (bucket.size === 0 && deviceClients.get(deviceId) === bucket) deviceClients.delete(deviceId);
    };
    req.once('close', cleanup);
    res.once('close', cleanup);
    res.once('error', cleanup);
  }

  function attachPublicClassStream(req, res, classId, ip = 'unknown') {
    const ipCount = publicIpCounts.get(ip) || 0;
    if (publicStreamCount >= MAX_PUBLIC_STREAMS || ipCount >= MAX_PUBLIC_PER_IP) {
      res.writeHead(429, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: '实时连接数过多，请稍后重试' }));
      return;
    }
    res.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    });
    res.flushHeaders?.();
    writeSse(res, 'connected', { classId, serverTime: Date.now() });

    const entry = { res, ip };
    let bucket = classWebClients.get(classId);
    if (!bucket) {
      bucket = new Set();
      classWebClients.set(classId, bucket);
    }
    bucket.add(entry);
    publicStreamCount++;
    publicIpCounts.set(ip, ipCount + 1);

    const ping = setInterval(() => {
      if (!writeSse(res, 'ping', { serverTime: Date.now() })) cleanup();
    }, 25000);
    ping.unref?.();

    const cleanup = () => {
      clearInterval(ping);
      if (bucket.delete(entry)) {
        publicStreamCount = Math.max(0, publicStreamCount - 1);
        const cur = (publicIpCounts.get(ip) || 1) - 1;
        if (cur <= 0) publicIpCounts.delete(ip);
        else publicIpCounts.set(ip, cur);
      }
      if (bucket.size === 0 && classWebClients.get(classId) === bucket) classWebClients.delete(classId);
    };
    req.once('close', cleanup);
    res.once('close', cleanup);
    res.once('error', cleanup);
  }

  function addLegacyWaiter(classId, wake) {
    let set = legacyWaiters.get(classId);
    if (!set) {
      set = new Set();
      legacyWaiters.set(classId, set);
    }
    if (set.size >= 512) return false;
    set.add(wake);
    return () => {
      set.delete(wake);
      if (set.size === 0) legacyWaiters.delete(classId);
    };
  }

  function broadcastDevices({ scope = 'global', targetId = '', event, data }) {
    for (const [devId, bucket] of deviceClients.entries()) {
      for (const entry of bucket) {
        const match =
          scope === 'global' ||
          (scope === 'device' && devId === targetId) ||
          (scope === 'class' && entry.classId === targetId);
        if (match) writeSse(entry.res, event, data);
      }
    }
  }

  function broadcastPublic({ scope = 'global', targetId = '', event, data }) {
    for (const [cid, bucket] of classWebClients.entries()) {
      if (scope === 'global' || cid === targetId) {
        for (const entry of bucket) writeSse(entry.res, event, data);
      }
    }
  }

  function notifyHomeworkChanged(classId, revision) {
    const waiters = legacyWaiters.get(classId);
    if (waiters) {
      for (const wake of [...waiters]) wake();
    }
    broadcastDevices({ scope: 'class', targetId: classId, event: 'homework', data: { classId, revision, serverTime: Date.now() } });
    broadcastPublic({ scope: 'class', targetId: classId, event: 'homework', data: { classId, revision, serverTime: Date.now() } });
  }

  function notifyPolicyChanged(scope, targetId, policyVersion) {
    broadcastDevices({ scope, targetId, event: 'policy', data: { scope, targetId, policyVersion, ts: Date.now() } });
    broadcastPublic({ scope, targetId, event: 'policy', data: { scope, targetId, policyVersion } });
  }

  function notifyAnnouncementsChanged(scope = 'global', targetId = '') {
    broadcastDevices({ scope, targetId, event: 'announcements', data: { ts: Date.now() } });
    broadcastPublic({ scope, targetId, event: 'announcements', data: { ts: Date.now() } });
  }

  function notifyPluginsChanged(scope = 'global', targetId = '') {
    broadcastDevices({ scope, targetId, event: 'plugins', data: { ts: Date.now() } });
  }

  function notifyUpdatePolicyChanged() {
    broadcastDevices({ scope: 'global', targetId: '', event: 'update', data: { ts: Date.now() } });
  }

  function pushCommand(command) {
    broadcastDevices({
      scope: command.scope,
      targetId: command.targetId || '',
      event: 'command',
      data: command,
    });
  }

  function isDeviceConnected(deviceId) {
    return (deviceClients.get(deviceId)?.size || 0) > 0;
  }

  function onlineStreamCount() {
    return deviceClients.size;
  }

  function disconnectDevice(id) {
    for (const entry of [...(deviceClients.get(id) || [])]) entry.res.end();
    deviceClients.delete(id);
  }
  function disconnectPublic(id) {
    for (const cid of id ? [id] : new Set([...classWebClients.keys(), ...legacyWaiters.keys()])) {
      for (const entry of [...(classWebClients.get(cid) || [])]) entry.res.end();
      classWebClients.delete(cid);
      for (const wake of [...(legacyWaiters.get(cid) || [])]) wake();
    }
  }

  function closeAll() {
    for (const bucket of deviceClients.values()) {
      for (const entry of bucket) { try { entry.res.end(); } catch {} }
    }
    for (const bucket of classWebClients.values()) {
      for (const entry of bucket) { try { entry.res.end(); } catch {} }
    }
    for (const set of legacyWaiters.values()) {
      for (const wake of [...set]) wake();
    }
    deviceClients.clear();
    classWebClients.clear();
    publicIpCounts.clear();
    legacyWaiters.clear();
    deviceStreamCount = 0;
    publicStreamCount = 0;
  }

  return {
    attachDeviceStream,
    attachPublicClassStream,
    addLegacyWaiter,
    broadcastDevices,
    broadcastPublic,
    notifyHomeworkChanged,
    notifyPolicyChanged,
    notifyAnnouncementsChanged,
    notifyPluginsChanged,
    notifyUpdatePolicyChanged,
    pushCommand,
    isDeviceConnected,
    onlineStreamCount,
    disconnectDevice, disconnectPublic, closeAll,
  };
}
