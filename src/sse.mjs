export function createEventHub() {
  // deviceId -> Set<{ res, classId }>
  const deviceClients = new Map();
  // classId -> Set<res>
  const classWebClients = new Map();
  // classId -> Set<() => void> (for legacy /v1/changes long-poll)
  const legacyWaiters = new Map();

  let totalStreams = 0;
  const MAX_STREAMS = 2000;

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
    if (totalStreams >= MAX_STREAMS) {
      res.writeHead(503, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Too many active event streams' }));
      return;
    }
    res.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    });
    res.flushHeaders?.();
    writeSse(res, 'connected', { deviceId, classId, ts: Date.now() });

    const entry = { res, classId: classId || '' };
    let bucket = deviceClients.get(deviceId);
    if (!bucket) {
      bucket = new Set();
      deviceClients.set(deviceId, bucket);
    }
    bucket.add(entry);
    totalStreams++;

    const ping = setInterval(() => {
      if (!writeSse(res, 'ping', { ts: Date.now() })) cleanup();
    }, 25000);
    ping.unref?.();

    const cleanup = () => {
      clearInterval(ping);
      if (bucket.delete(entry)) totalStreams = Math.max(0, totalStreams - 1);
      if (bucket.size === 0) deviceClients.delete(deviceId);
    };
    req.once('close', cleanup);
    res.once('close', cleanup);
    res.once('error', cleanup);
  }

  function attachPublicClassStream(req, res, classId) {
    if (totalStreams >= MAX_STREAMS) {
      res.writeHead(503, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Too many active event streams' }));
      return;
    }
    res.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    });
    res.flushHeaders?.();
    writeSse(res, 'connected', { classId, ts: Date.now() });

    let bucket = classWebClients.get(classId);
    if (!bucket) {
      bucket = new Set();
      classWebClients.set(classId, bucket);
    }
    bucket.add(res);
    totalStreams++;

    const ping = setInterval(() => {
      if (!writeSse(res, 'ping', { ts: Date.now() })) cleanup();
    }, 25000);
    ping.unref?.();

    const cleanup = () => {
      clearInterval(ping);
      if (bucket.delete(res)) totalStreams = Math.max(0, totalStreams - 1);
      if (bucket.size === 0) classWebClients.delete(classId);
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
        for (const res of bucket) writeSse(res, event, data);
      }
    }
  }

  function notifyHomeworkChanged(classId, revision) {
    const waiters = legacyWaiters.get(classId);
    if (waiters) {
      for (const wake of [...waiters]) wake();
    }
    broadcastDevices({ scope: 'class', targetId: classId, event: 'homework', data: { classId, revision } });
    broadcastPublic({ scope: 'class', targetId: classId, event: 'homework', data: { classId, revision } });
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

  function closeAll() {
    for (const bucket of deviceClients.values()) {
      for (const entry of bucket) {
        try { entry.res.end(); } catch {}
      }
    }
    for (const bucket of classWebClients.values()) {
      for (const res of bucket) {
        try { res.end(); } catch {}
      }
    }
    for (const set of legacyWaiters.values()) {
      for (const wake of [...set]) wake();
    }
    deviceClients.clear();
    classWebClients.clear();
    legacyWaiters.clear();
    totalStreams = 0;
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
    closeAll,
  };
}
