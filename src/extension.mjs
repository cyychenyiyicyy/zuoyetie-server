// Shared by the SDK and the control plane. Keep in sync with ExtensionScene.
export function checkExtension(manifest) {
  if (!Object.hasOwn(manifest, 'extension')) return;
  const valid = (ok, field) => {
    if (!ok) throw Object.assign(new Error('Invalid extension: ' + field), { status: 400 });
  };
  const obj = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const e = manifest.extension;
  const perms = manifest.permissions;
  const allowed = new Set(['ui:slots','ui:override','theme:write','theme:read','homework:read','subjects:read',
    'storage:kv','settings:register','settings:read','ui:modal','dock:page']);
  valid(obj(e) && e.api === 1 && Object.keys(e).every(k =>
    ['api','priority','theme','assets','resources','commands','data','vars','views','layout'].includes(k)), 'api');
  valid(typeof manifest.id === 'string' && typeof manifest.version === 'string' && /^[a-z0-9][a-z0-9._-]{2,64}$/.test(manifest.id) && !manifest.id.includes('..') &&
    /^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(manifest.version), 'id/version');
  valid(Array.isArray(perms) && perms.length && perms.every(p => allowed.has(p)), 'permissions');
  valid(Number.isInteger(e.priority ?? 0) && Math.abs(e.priority ?? 0) <= 100, 'priority');
  for (const key of ['runtimeScript','backgroundServices','hooks','uiSlots','uiOverrides','dockPages',
    'dockCapsules','dockButtons','syncProviders','boardCards','settingsPages']) {
    valid(!(key in manifest) || (Array.isArray(manifest[key]) && !manifest[key].length), key);
  }
  let count = 0;
  function budget(v, depth) {
    valid(++count <= 12000 && depth <= 32, 'depth/size');
    if (v && typeof v === 'object') for (const child of Object.values(v)) budget(child,depth+1);
    if (typeof v === 'number') valid(Number.isFinite(v) && Math.abs(v) <= 1e15, 'number');
  }
  budget(manifest, 0);
  valid(Buffer.byteLength(JSON.stringify(manifest)) <= 2097152, '2 MiB');
  const identifier = k => typeof k === 'string' && /^[a-zA-Z][\w.-]{0,47}$/.test(k);
  const settings = manifest.settings ?? [];
  valid(Array.isArray(settings) && settings.length <= 32 && (!settings.length || perms.includes('settings:register')) &&
    settings.every(s => identifier(s?.key) && s.type !== 'action'), 'settings');
  if (e.theme) valid(perms.includes('theme:write') && e.theme.schema === 1 && e.theme.name &&
    /^[a-z][a-z0-9_-]{0,47}$/.test(e.theme.id), 'theme');
  valid(obj(e.assets ?? {}) && Object.keys(e.assets ?? {}).length <= 16, 'assets');
  valid(obj(e.resources ?? {}) && Object.keys(e.resources ?? {}).length<=12,'resources');
  for(const [name,v] of Object.entries(e.resources ?? {})){
    valid(/^[a-zA-Z][\w-]{0,47}\.(ttf|otf|mp3|ogg|mp4|webm|svg)$/.test(name) && typeof v==='string','resource');
    const payload=Buffer.from(v,'base64');
    valid(payload.length>0 && payload.length<=524288 && payload.toString('base64')===v,'resource size');
  }
  let pixels = 0;
  for (const [name,v] of Object.entries(e.assets ?? {})) {
    valid(name.length <= 64 && typeof v === 'string', 'asset');
    const bytes = Buffer.from(v,'base64');
    valid(bytes.length >= 30 && bytes.length <= 524288 && bytes.toString('base64') === v, 'image');
    let w, h;
    if (bytes.readUInt32BE() === 0x89504e47 && bytes.readUInt32BE(4)===0x0d0a1a0a && bytes.readUInt32BE(12)===0x49484452) {
      w=bytes.readUInt32BE(16); h=bytes.readUInt32BE(20);
    } else {
      valid(bytes.toString('latin1',0,4)==='RIFF' && bytes.toString('latin1',8,12)==='WEBP','WebP');
      switch(bytes.toString('latin1',12,16)) {
        case 'VP8 ': w=bytes.readUInt16LE(26)&16383; h=bytes.readUInt16LE(28)&16383; break;
        case 'VP8L': w=(bytes.readUInt32LE(21)&16383)+1; h=((bytes.readUInt32LE(21)>>>14)&16383)+1; break;
        case 'VP8X':
          valid(!(bytes[20]&2),'animated image');
          w=bytes.readUIntLE(24,3)+1; h=bytes.readUIntLE(27,3)+1; break;
        default: valid(false,'image format');
      }
    }
    pixels+=w*h;
    valid(w>0 && h>0 && w<=2048 && h<=2048 && pixels<=4000000,'pixel budget');
  }
  const ops = new Map(Object.entries({if:3,at:2,format:2,iso:1,'+':2,'-':2,'*':2,'/':2,'%':2,
    min:2,max:2,lt:2,eq:2,floor:1,ceil:1,abs:1,cos:1,sin:1,ease:1}));
  function expr(x) {
    if (Array.isArray(x)) {
      valid(ops.get(x[0]) === x.length-1, 'operator');
      x.slice(1).forEach(expr);
    } else valid(typeof x === 'number' || (typeof x === 'string' && x.length <= 512), 'expression');
  }
  function box(x) {
    valid(Array.isArray(x) && x.length === 4, 'box');
    x.forEach(expr);
  }
  valid(obj(e.vars ?? {}) && obj(e.data ?? {}),'variables');
  Object.values(e.vars ?? {}).forEach(expr);
  for (const v of Object.values(e.data ?? {})) valid(Array.isArray(v) && v.length <= 256 &&
    v.every(x=>typeof x==='number'||typeof x==='string'&&x.length<=512),'data');
  const layout=e.layout ?? [], views=e.views ?? [];
  valid(Array.isArray(layout) && layout.length<=16 && (!layout.length || perms.includes('ui:override')), 'layout');
  for (const r of layout) {
    valid(Number.isInteger(r?.min) && Number.isInteger(r?.max) && r.min>=1 && r.max<=32 && r.min<=r.max,'range');
    box(r.card);
    if (r.stage) box(r.stage);
  }
  let nodes=0;
  function draw(list,depth=0) {
    valid(Array.isArray(list) && depth<=10, 'layers');
    for (const layer of list) {
      valid(++nodes<=220 && ['group','rect','ellipse','text','path','image'].includes(layer?.kind), 'primitive');
      for (const [k,v] of Object.entries(layer)) {
        if (k==='children') draw(v,depth+1);
        else if (k==='clip') box(v);
        else if (k!=='kind') {
          valid('x y w h angle rx scale alpha when fill stroke radius text font weight asset d align'.split(' ').includes(k),'property');
          expr(v);
        }
      }
    }
  }
  const capabilities = {set:'storage:kv',highlight:'subjects:read',open:'subjects:read',filter:'ui:override',
    modal:'ui:modal',page:'dock:page',view:'ui:override'};
  valid(Array.isArray(views) && views.length<=8 && (!views.length || perms.includes('ui:slots')) &&
    (views.length || layout.length || e.theme), 'views');
  function command(tap) {
    valid(obj(tap) && perms.includes(capabilities[tap.action]) && (tap.action!=='set'||identifier(tap.key)), 'action');
    expr(tap.value);
  }
  const commands=e.commands ?? {};
  valid(obj(commands) && Object.keys(commands).length<=32,'commands');
  Object.values(commands).forEach(command);
  for (const v of views) {
    valid(obj(v) && ['stage','before','after','background','foreground','overlay','card','modal','page'].includes(v.slot), 'slot');
    valid(Number.isInteger(v.fps ?? 0) && (v.fps ?? 0)>=0 && (v.fps ?? 0)<=60,'fps');
    if (['modal','page'].includes(v.slot)) valid(perms.includes(capabilities[v.slot]),'slot permission');
    valid(Array.isArray(v.size) && v.size.length===2 && v.size.every(x=>typeof x==='number'&&x>=1&&x<=4096),'size');
    if (v.box) box(v.box);
    if (v.animate!=null) expr(v.animate);
    const before = nodes;
    draw(v.draw);
    if (v.slot==='card') valid(!v.fps && nodes-before<=12, 'decorator');
    const taps=v.taps ?? [];
    valid(Array.isArray(taps) && taps.length<=16 && (!taps.length||!['card','background','foreground'].includes(v.slot)),'taps');
    for (const tap of taps) {
      valid(obj(tap),'tap');
      box(tap.box);
      if (tap.command!=null) valid(Object.hasOwn(commands,tap.command) && tap.action==null,'command');
      else command(tap);
    }
  }
}
