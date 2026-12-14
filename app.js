'use strict';

/* ---------- التخزين داخل المتصفح (بدل السيرفر) ---------- */
const pad = n => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const clock = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const uid = () => hex(crypto.getRandomValues(new Uint8Array(9)));
const fail = (status, msg) => { throw Object.assign(new Error(msg), { status }); };
async function hash(password, salt = 'v2.' + uid()) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  return salt + ':' + hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: salt.startsWith('v2.') ? 600000 : 100000 }, key, 256));
}
const verify = async (p, stored) => await hash(p, stored.split(':')[0]) === stored;
const DUMMY = 'x:0';
/* ---------- البيانات ---------- */
const seed = () => ({
  users: [],
  services: [{ id: 's1', name: 'قص شعر', price: '150', duration: '45' }, { id: 's2', name: 'تنظيف بشرة', price: '300', duration: '60' }],
  staff: [], branches: [{ id: 'b1', name: 'الفرع الرئيسي', address: 'اكتب العنوان', phone: '01000000000', manager: 'اكتب الاسم' }],
  stock: [], cameras: [], bookings: [], courses: [], trainees: [], complaints: [], attendance: [], notes: [], messages: [],
  clients: [],
  contact: { phone: '01000000000', email: 'info@example.com', address: 'اكتب العنوان' }
});

const KEY = 'moody-v2';
let db = seed(), sid = '';
try {
  const saved = JSON.parse(localStorage.getItem(KEY));
  if (saved) db = { ...db, ...saved };
  else { // نقل بيانات النسخة السابقة
    const v1 = JSON.parse(localStorage.getItem('moody-v1'));
    if (v1) { db = { ...db, ...v1, users: [] }; db.attendance = db.attendance.map(a => ({ ...a, staffId: a.staffId || a.emp })); }
  }
  if (!db.hasClients) { // ترقية البيانات القديمة مرة واحدة
    if (db.menus && !db.menus.staff.includes('clients')) db.menus.staff.push('clients');
    db.pendingClients = true;
  }
  sid = sessionStorage.getItem(KEY) || '';
} catch {}
function save() { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { toast('تعذر الحفظ في هذا المتصفح'); } }
const keep = v => { sid = v; try { sessionStorage.setItem(KEY, v); } catch {} };
const currentUser = () => db.users.find(u => u.id === sid && u.active) || null;
const startSession = (res, u) => keep(u.id);
const setCookie = () => keep('');
const cookieToken = () => '';
const sha = s => s;
const sessions = new Map();
const endSessions = () => {};
const HITS = 'moody-hits';
const hits = new Map((() => { try { return JSON.parse(localStorage.getItem(HITS)) || []; } catch { return []; } })());
const keepHits = () => { try { localStorage.setItem(HITS, JSON.stringify([...hits])); } catch {} };
function limit(key, max, windowMs) {
  if (key.startsWith('write:')) return;
  const now = Date.now(); let h = hits.get(key);
  if (!h || h.reset < now) hits.set(key, h = { n: 0, reset: now + windowMs });
  ++h.n; keepHits();
  if (h.n > max) fail(429, 'محاولات كثيرة، حاول بعد شوية');
}
function checkPassword(p) {
  if (typeof p !== 'string' || p.length < 8 || p.length > 100 || !/\p{L}/u.test(p) || !/\d/.test(p)) fail(400, 'كلمة المرور ٨ على الأقل وفيها حروف وأرقام');
  return p;
}
function checkUsername(u) {
  u = String(u || '').trim().toLowerCase();
  if (!/^[\p{L}\p{N}_.]{3,30}$/u.test(u)) fail(400, 'اسم المستخدم من ٣ إلى ٣٠ حرف أو رقم بدون مسافات');
  if (db.users.some(x => x.username === u)) fail(409, 'اسم المستخدم مستخدم بالفعل');
  return u;
}

/* ---------- الحقول: [المفتاح, العنوان, النوع, الاختيارات] ---------- */
const branch = ['branch', 'الفرع', 'select', 'branches.name'];
const T = {
  clients: ['العملاء', [['name', 'اسم العميلة'], ['phone', 'الموبايل', 'tel'], branch, ['notes', 'ملاحظات', 'textarea']]],
  services: ['الخدمات والأسعار', [['name', 'الخدمة'], ['price', 'السعر (ج.م)', 'number'], ['duration', 'المدة (دقيقة)', 'number']]],
  staff: ['الموظفين ومواعيدهم', [['name', 'الاسم'], ['job', 'الوظيفة'], branch, ['start', 'ميعاد الحضور', 'time'], ['end', 'ميعاد الانصراف', 'time']]],
  branches: ['قائمة الفروع', [['name', 'اسم الفرع'], ['address', 'العنوان'], ['phone', 'التليفون', 'tel'], ['manager', 'مدير الفرع']]],
  stock: ['المخزون', [['item', 'الصنف'], branch, ['qty', 'الكمية', 'number'], ['min', 'حد إعادة الطلب', 'number'], ['unit', 'الوحدة']]],
  cameras: ['الكاميرات', [['name', 'اسم الكاميرا'], branch, ['url', 'رابط البث (اختياري)', 'url']]],
  bookings: ['الحجوزات', [['client', 'اسم العميلة'], ['phone', 'الموبايل', 'tel'], branch, ['service', 'الخدمة', 'select', 'services.name'], ['date', 'التاريخ', 'date'], ['time', 'الساعة', 'time'], ['status', 'الحالة', 'select', ['مؤكد', 'تم', 'ملغي']]]],
  courses: ['الكورسات المتاحة', [['name', 'اسم الكورس'], ['start', 'تاريخ البداية', 'date'], ['price', 'السعر (ج.م)', 'number'], ['seats', 'عدد المقاعد', 'number']]],
  trainees: ['التسجيل في الكورسات', [['name', 'اسم المتدربة'], ['phone', 'الموبايل', 'tel'], ['course', 'الكورس', 'select', 'courses.name'], ['paid', 'المدفوع (ج.م)', 'number']]],
  complaints: ['الشكاوى والمقترحات', [['type', 'النوع', 'select', ['شكوى', 'اقتراح']], ['name', 'الاسم'], branch, ['text', 'التفاصيل', 'textarea'], ['status', 'الحالة', 'select', ['جديدة', 'جاري المتابعة', 'تم الحل']]]]
};

/* ---------- الصلاحيات ---------- */
const STAFF_WRITE = ['clients', 'stock', 'bookings', 'trainees', 'complaints'];
const STAFF_READ = [...STAFF_WRITE, 'services', 'staff', 'branches', 'courses', 'cameras', 'attendance', 'notes', 'messages'];
const CUSTOMER_ADD = ['bookings', 'trainees', 'complaints'];
const HIDDEN_FROM_CUSTOMER = ['status', 'paid'];  // السيرفر هو اللي يحددها
const fieldsFor = (role, t) => T[t][1].filter(f => role !== 'customer' || !HIDDEN_FROM_CUSTOMER.includes(f[0]));

function options(source) {
  if (Array.isArray(source)) return source;
  const [t, k] = source.split('.');
  return db[t].map(r => r[k]);
}
// يقبل الحقول المعروفة فقط ويتأكد من كل قيمة
function clean(fields, body) {
  const out = {};
  for (const [k, label, type = 'text', source] of fields) {
    const v = String(body[k] ?? '').trim();
    if (!v && (k === 'url' || k === 'notes')) { out[k] = ''; continue; }
    const ok = v && v.length <= (type === 'textarea' ? 1000 : 200) && (
      type === 'number' ? /^\d{1,9}(\.\d{1,2})?$/.test(v) :
      type === 'date' ? /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v)) :
      type === 'time' ? /^([01]\d|2[0-3]):[0-5]\d$/.test(v) :
      type === 'tel' ? /^\+?[\d\s-]{7,20}$/.test(v) :
      type === 'email' ? /^\S+@\S+\.\S+$/.test(v) :
      type === 'url' ? /^https?:\/\/[^\s"'<>]+$/i.test(v) :
      type === 'select' ? options(source).includes(v) : true);
    if (!ok) fail(400, 'قيمة غير صحيحة: ' + label);
    out[k] = v;
  }
  return out;
}
function rules(t, row, old, user) {
  if (t === 'clients' && db.clients.some(c => c !== old && c.phone === row.phone)) fail(409, 'رقم الموبايل مسجل لعميلة تانية');
  if (t === 'bookings' && row.status !== 'ملغي' && db.bookings.some(b => b !== old && b.status !== 'ملغي' && ['branch', 'date', 'time', 'service'].every(k => b[k] === row[k]))) fail(409, 'الميعاد ده محجوز، اختاري ميعاد تاني');
  if (t === 'bookings' && user.role === 'customer' && `${row.date} ${row.time}` <= `${today()} ${clock()}`) fail(400, 'اختاري ميعاد قادم');
  if (t === 'trainees' && (!old || old.course !== row.course)) {
    const c = db.courses.find(c => c.name === row.course);
    const list = db.trainees.filter(x => x.course === row.course);
    if (list.length >= +c.seats) fail(409, 'الكورس مكتمل العدد');
    if (user.role === 'customer' && list.some(x => x.owner === user.id)) fail(409, 'إنتِ مسجلة في الكورس ده بالفعل');
  }
  if (['branches', 'courses', 'services'].includes(t) && db[t].some(r => r !== old && r.name === row.name)) fail(409, 'الاسم موجود بالفعل');
}

/* ---------- القوائم اللي المدير يقدر يظهرها أو يخفيها ---------- */
const MENUS = {
  staff: ['clients', 'stock', 'attendance', 'cameras', 'report', 'bookings', 'courses', 'complaints', 'contact'],
  customer: ['bookings', 'courses', 'complaints', 'contact']
};
const allowed = (role, menu) => role === 'admin' || !MENUS[role].includes(menu) || !db.menus?.[role] || db.menus[role].includes(menu);
// كل جدول بيانات والقوائم اللي محتاجاه
const NEEDS = { clients: ['clients'], stock: ['stock', 'report'], cameras: ['cameras'], bookings: ['bookings', 'report'], trainees: ['courses'], complaints: ['complaints'], messages: ['contact'], attendance: ['attendance', 'report'], notes: ['report'] };
const MENU_OF = { clients: 'clients', stock: 'stock', cameras: 'cameras', bookings: 'bookings', trainees: 'courses', complaints: 'complaints' };

const publicUser = u => ({ id: u.id, username: u.username, name: u.name, phone: u.phone, role: u.role, staffId: u.staffId || '', active: u.active });

// كل دور يشوف بياناته المسموحة فقط
const addClient = u => { if (!db.clients.some(c => c.phone === u.phone)) db.clients.push({ id: uid(), name: u.name, phone: u.phone, branch: db.branches[0]?.name || '', notes: 'حساب على الموقع' }); };
function view(user) {
  const data = {
    services: db.services,
    branches: db.branches.map(({ id, name, address, phone, manager }) => user && user.role !== 'customer' ? { id, name, address, phone, manager } : { id, name, address, phone }),
    courses: db.courses.map(c => ({ ...c, left: Math.max(0, c.seats - db.trainees.filter(x => x.course === c.name).length) })),
    contact: db.contact
  };
  if (!user) return { me: null, data };
  if (user.role === 'admin') {
    for (const t of STAFF_READ) if (!['branches', 'courses'].includes(t)) data[t] = db[t];
    data.users = db.users.map(publicUser);
  } else if (user.role === 'staff') {
    for (const t of STAFF_READ) if (!['branches', 'courses'].includes(t)) data[t] = db[t];
  } else {
    for (const t of CUSTOMER_ADD) data[t] = db[t].filter(r => r.owner === user.id);
  }
  if (user.role !== 'admin') for (const [t, menus] of Object.entries(NEEDS)) if (data[t] && !menus.some(x => allowed(user.role, x))) data[t] = [];
  const tables = {};
  for (const t of Object.keys(T)) if (user.role !== 'customer' || CUSTOMER_ADD.includes(t) || t === 'services') tables[t] = [T[t][0], fieldsFor(user.role, t)];
  return { me: publicUser(user), menus: db.menus || MENUS, lists: MENUS, data, tables, today: today() };
}

if (db.pendingClients) {
  db.users.filter(u => u.role === 'customer').forEach(u => { if (!db.clients.some(c => c.phone === u.phone)) db.clients.push({ id: uid(), name: u.name, phone: u.phone, branch: db.branches[0]?.name || '', notes: 'حساب على الموقع' }); });
  delete db.pendingClients; db.hasClients = true; save();
}
async function api(req, res, url, body, ip, m) {
  const [, , a, b, c] = url.split('/');
  const user = currentUser(req);
  const need = (...roles) => { if (!user) fail(401, 'سجل الدخول أولاً'); if (roles.length && !roles.includes(user.role)) fail(403, 'ليس لديك صلاحية'); };

  if (m === 'GET' && a === 'data') return { ...view(user), setup: !db.users.some(u => u.role === 'admin') };
  if (m !== 'GET') limit('write:' + ip, 120, 60000);

  if (m === 'POST' && a === 'setup') { // أول مرة: إنشاء حساب المدير
    if (db.users.some(u => u.role === 'admin')) fail(403, 'المدير موجود بالفعل');
    const info = clean([['name', 'الاسم'], ['phone', 'الموبايل', 'tel']], body);
    const password = await hash(checkPassword(body.password));
    const u = { id: uid(), ...info, username: checkUsername(body.username), password, role: 'admin', active: true };
    db.users.push(u); save(); startSession(res, u);
    return view(u);
  }
  if (m === 'POST' && a === 'register') { // للعميلات فقط، الدور ثابت من السيرفر
    limit('reg:' + ip, 5, 3600000);
    const info = clean([['name', 'الاسم'], ['phone', 'الموبايل', 'tel']], body);
    const password = await hash(checkPassword(body.password));
    const u = { id: uid(), ...info, username: checkUsername(body.username), password, role: 'customer', active: true };
    db.users.push(u); addClient(u); save(); startSession(res, u);
    return view(u);
  }
  if (m === 'POST' && a === 'login') {
    const name = String(body.username || '').trim().toLowerCase().slice(0, 30);
    const key = `login:${ip}:${name}`;
    limit('loginip:' + ip, 30, 900000);
    limit(key, 5, 900000);
    const u = db.users.find(x => x.username === name);
    const good = await verify(String(body.password || '').slice(0, 100), u ? u.password : DUMMY);
    if (!u || !good || !u.active) fail(401, 'اسم المستخدم أو كلمة المرور غير صحيحة');
    hits.delete(key); keepHits(); startSession(res, u);
    return view(u);
  }
  if (m === 'POST' && a === 'logout') {
    const t = cookieToken(req); if (t) sessions.delete(sha(t));
    setCookie(res, '', 0); return view(null);
  }
  if (m === 'POST' && a === 'messages') {
    limit('msg:' + ip, 5, 3600000);
    db.messages.push({ id: uid(), ...clean([['name', 'الاسم'], ['phone', 'الموبايل', 'tel'], ['text', 'الرسالة', 'textarea']], body) });
    if (db.messages.length > 1000) db.messages.shift();
    save(); return view(user);
  }

  need();
  const menu = a === 't' ? MENU_OF[b] : { attendance: 'attendance', notes: 'report', cancel: 'bookings' }[a];
  if (menu && !allowed(user.role, menu)) fail(403, 'القائمة دي غير متاحة لحسابك');
  if (a === 'menus' && m === 'PUT') {
    need('admin');
    db.menus = Object.fromEntries(Object.entries(MENUS).map(([r, list]) => [r, list.filter(k => body[`${r}.${k}`] === 'on')]));
    save(); return view(user);
  }
  if (m === 'POST' && a === 'password') {
    limit('pw:' + user.id, 5, 900000);
    if (!await verify(String(body.old || ''), user.password)) fail(400, 'كلمة المرور الحالية غلط');
    user.password = await hash(checkPassword(body.password));
    endSessions(user.id, sha(cookieToken(req))); save(); return view(user);
  }

  if (a === 'users') {
    need('admin');
    const old = b && db.users.find(u => u.id === b);
    if (b && !old) fail(404, 'غير موجود');
    if (m === 'DELETE' && old) {
      if (old === user) fail(400, 'لا يمكنك حذف حسابك');
      db.users = db.users.filter(u => u !== old); endSessions(old.id); save(); return view(user);
    }
    if ((m === 'POST' && !b) || (m === 'PUT' && old)) {
      const info = clean([['name', 'الاسم'], ['phone', 'الموبايل', 'tel'], ['role', 'نوع الحساب', 'select', ['admin', 'staff', 'customer']], ['active', 'الحالة', 'select', ['yes', 'no']]], body);
      info.active = info.active === 'yes';
      info.staffId = info.role === 'staff' && db.staff.some(s => s.id === body.staffId) ? body.staffId : '';
      if (old === user && (info.role !== 'admin' || !info.active)) fail(400, 'لا يمكنك إيقاف أو تغيير صلاحية حسابك');
      const password = old && !body.password ? null : await hash(checkPassword(body.password));
      if (old) {
        Object.assign(old, info);
        if (password) old.password = password;
        if (old !== user) endSessions(old.id);
      } else db.users.push({ id: uid(), ...info, username: checkUsername(body.username), password });
      if (info.role === 'customer') addClient(info);
      save(); return view(user);
    }
  }

  if (a === 'attendance' && m === 'POST') {
    need('admin', 'staff');
    const row = b && db.attendance.find(x => x.id === b);
    const staffId = row ? row.staffId : body.staffId;
    if (user.role === 'staff' && staffId !== user.staffId) fail(403, 'تقدر تسجل حضورك وانصرافك فقط');
    if (b) { if (!row || row.out) fail(400, 'تم التسجيل بالفعل'); row.out = clock(); }
    else {
      const s = db.staff.find(x => x.id === staffId);
      if (!s || db.attendance.some(x => x.staffId === s.id && x.date === today())) fail(400, 'تم التسجيل بالفعل');
      db.attendance.push({ id: uid(), staffId: s.id, name: s.name, branch: s.branch, date: today(), in: clock(), out: '' });
    }
    save(); return view(user);
  }

  if (a === 'notes' && m === 'POST') {
    need('admin', 'staff');
    const { date } = clean([['date', 'التاريخ', 'date']], body);
    const br = db.branches.some(x => x.name === body.branch) ? body.branch : '';
    const text = String(body.text || '').slice(0, 2000);
    const n = db.notes.find(x => x.date === date && x.branch === br);
    if (n) n.text = text; else db.notes.push({ id: uid(), date, branch: br, text });
    save(); return view(user);
  }

  if (a === 'contact' && m === 'PUT') {
    need('admin');
    db.contact = clean([['phone', 'التليفون', 'tel'], ['email', 'البريد', 'email'], ['address', 'العنوان']], body);
    save(); return view(user);
  }

  if (a === 'messages-delete' && m === 'DELETE') {
    need('admin'); db.messages = db.messages.filter(x => x.id !== b); save(); return view(user);
  }

  if (a === 'cancel' && m === 'POST') {
    const r = db.bookings.find(x => x.id === b && x.owner === user.id && x.status === 'مؤكد');
    if (!r) fail(404, 'غير موجود');
    r.status = 'ملغي'; save(); return view(user);
  }

  if (a === 't' && Object.hasOwn(T, b)) {
    const old = c && db[b].find(r => r.id === c);
    if (c && !old) fail(404, 'غير موجود');
    if (m === 'DELETE' && old) {
      need('admin'); db[b] = db[b].filter(r => r !== old); save(); return view(user);
    }
    if ((m === 'POST' && !c) || (m === 'PUT' && old)) {
      if (user.role === 'staff' && !STAFF_WRITE.includes(b)) fail(403, 'ليس لديك صلاحية');
      if (user.role === 'customer' && (old || !CUSTOMER_ADD.includes(b))) fail(403, 'ليس لديك صلاحية');
      const row = clean(fieldsFor(user.role, b), body);
      if (user.role === 'customer') {
        if (db[b].filter(r => r.owner === user.id).length >= 50) fail(429, 'وصلت للحد الأقصى');
        if (b === 'bookings') row.status = 'مؤكد';
        if (b === 'trainees') row.paid = '0';
        if (b === 'complaints') row.status = 'جديدة';
      }
      rules(b, row, old, user);
      if (old) {
        const link = { branches: 'branch', courses: 'course', services: 'service' }[b];
        if (link && old.name !== row.name) for (const list of Object.values(db)) if (Array.isArray(list)) for (const r of list) if (r[link] === old.name) r[link] = row.name;
        Object.assign(old, row);
      } else db[b].push({ id: uid(), ...row, ...(user.role === 'customer' ? { owner: user.id } : {}) });
      save(); return view(user);
    }
  }
  fail(404, 'غير موجود');
}

// الواجهة فقط للعرض: كل الصلاحيات والتحقق في السيرفر
const $ = (s, r = document) => r.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let S = { me: null, data: {} }, page = 'home', editing = null, armed = null, reportDate = '', reportBranch = '';

function toast(t) { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => el.hidden = true, 3000); }
async function call(method, url, body) {
  try {
    S = JSON.parse(JSON.stringify(await api({}, {}, '/api/' + url, { ...body }, 'local', method)));
    return true;
  } catch (e) { toast(e.status ? e.message : 'حدث خطأ'); return false; }
}
/* ---------- عناصر مشتركة ---------- */
function input(name, label, type = 'text', value = '', extra = 'required') {
  if (type === 'textarea') return `<label>${label}<textarea name="${name}" rows="2" ${extra}>${esc(value)}</textarea></label>`;
  return `<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
}
function select(name, label, opts, value) {
  return `<label>${label}<select name="${name}">${opts.map(o => { const [v, t] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}" ${v === value ? 'selected' : ''}>${esc(t)}</option>`; }).join('')}</select></label>`;
}
const table = (head, rows) => `<div class="scroll"><table><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('') || `<tr><td colspan="${head.length}">لا توجد بيانات بعد</td></tr>`}</tbody></table></div>`;
const tr = cells => `<tr>${cells.map(c => `<td>${c}</td>`).join('')}</tr>`;
const stat = (n, t) => `<div class="card stat"><b>${esc(n)}</b>${esc(t)}</div>`;
const role = () => S.me.role;

function canWrite(t) {
  if (role() === 'admin') return true;
  if (role() === 'staff') return ['clients', 'stock', 'bookings', 'trainees', 'complaints'].includes(t);
  return ['bookings', 'trainees', 'complaints'].includes(t);
}
function crud(name) {
  const [title, fields] = S.tables[name];
  const rows = S.data[name] || [];
  const customer = role() === 'customer';
  const row = editing?.name === name ? rows.find(r => r.id === editing.id) : null;
  const def = { date: S.today, ...(customer ? { client: S.me.name, name: S.me.name, phone: S.me.phone } : {}) };
  const form = !canWrite(name) ? '' : `<form class="add" data-form="t" data-table="${name}">${fields.map(([k, label, type = 'text', src]) => {
    const val = row ? row[k] : def[type === 'date' ? 'date' : k] ?? '';
    if (type === 'select') { const [t, key] = Array.isArray(src) ? [] : src.split('.'); return select(k, label, t ? (S.data[t] || []).map(r => r[key]) : src, val); }
    return input(k, label, type, val, k === 'url' || k === 'notes' ? '' : type === 'number' ? 'required min="0" step="any"' : 'required');
  }).join('')}<button>${row ? 'حفظ التعديل' : 'إضافة'}</button>${row ? '<button type="button" class="sec" data-cancel>إلغاء</button>' : ''}</form>`;
  const cell = (r, k) => {
    if (name === 'stock' && k === 'qty' && +r.qty <= +r.min) return `<span class="low">${esc(r.qty)} (ناقص)</span>`;
    if (k === 'url') return /^https?:\/\//i.test(r.url) ? `<a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">فتح البث</a>` : '—';
    return esc(r[k]);
  };
  const actions = r => {
    if (customer) return name === 'bookings' && r.status === 'مؤكد' ? `<button class="del" data-del="cancel/${r.id}">إلغاء الحجز</button>` : '';
    return (canWrite(name) ? `<button class="sec" data-edit="${name}:${r.id}">تعديل</button> ` : '') + (role() === 'admin' ? `<button class="del" data-del="t/${name}/${r.id}">حذف</button>` : '');
  };
  return `<div class="card"><h3>${title}</h3>${form}${table([...fields.map(f => f[1]), ''], rows.map(r => tr([...fields.map(f => cell(r, f[0])), actions(r)])))}</div>`;
}

/* ---------- الصفحة الرئيسية العامة ---------- */
function publicInfo() {
  const d = S.data;
  return `<div class="card"><h3>خدماتنا</h3>${table(['الخدمة', 'السعر', 'المدة'], d.services.map(s => tr([esc(s.name), esc(s.price) + ' ج.م', esc(s.duration) + ' دقيقة'])))}</div>
  <div class="card"><h3>الكورسات</h3>${table(['الكورس', 'البداية', 'السعر', 'المقاعد المتاحة'], d.courses.map(c => tr([esc(c.name), esc(c.start), esc(c.price) + ' ج.م', c.left])))}</div>
  <div class="card"><h3>فروعنا</h3>${table(['الفرع', 'العنوان', 'التليفون'], d.branches.map(b => tr([esc(b.name), esc(b.address), esc(b.phone)])))}</div>`;
}
function home() {
  if (S.setup) return `<header><h1 class="logo">مودى بيوتى سنتر</h1></header><p></p><div class="two card"><form data-form="setup"><h3>إعداد أول مرة: حساب المدير</h3>${input('name', 'الاسم')}${input('phone', 'الموبايل', 'tel')}${input('username', 'اسم المستخدم')}${input('password', 'كلمة المرور (٨ حروف أو أكثر)', 'password', '', 'required minlength="8" autocomplete="new-password"')}<button>إنشاء حساب المدير</button></form></div>`;
  const c = S.data.contact;
  return `<header><h1 class="logo">مودى بيوتى سنتر</h1><span>احجزي ميعادك أونلاين</span></header>
  <p></p><div class="two card">
    <form data-form="login"><h3>تسجيل الدخول</h3>${input('username', 'اسم المستخدم', 'text', '', 'required autocomplete="username"')}${input('password', 'كلمة المرور', 'password', '', 'required autocomplete="current-password"')}<button>دخول</button></form>
    <form data-form="register"><h3>حساب جديد للعميلات</h3>${input('name', 'الاسم')}${input('phone', 'الموبايل', 'tel')}${input('username', 'اسم المستخدم', 'text', '', 'required autocomplete="username"')}${input('password', 'كلمة المرور (٨ حروف أو أكثر)', 'password', '', 'required minlength="8" autocomplete="new-password"')}<button>إنشاء الحساب</button></form>
  </div>${publicInfo()}
  <div class="card"><h3>اتصل بنا</h3><p>التليفون: ${esc(c.phone)} — البريد: ${esc(c.email)}<br>${esc(c.address)}</p>
  <form class="add" data-form="messages">${input('name', 'الاسم')}${input('phone', 'الموبايل', 'tel')}${input('text', 'رسالتك', 'textarea')}<button>إرسال</button></form></div>`;
}

/* ---------- صفحات النظام ---------- */
const roleNames = { admin: 'مدير', staff: 'موظف', customer: 'عميلة' };
function usersPage() {
  const u = editing?.name === 'users' ? S.data.users.find(x => x.id === editing.id) : null;
  return `<div class="card"><h3>${u ? 'تعديل حساب ' + esc(u.username) : 'إضافة حساب'}</h3><form class="add" data-form="users">
    ${input('name', 'الاسم', 'text', u?.name)}${input('phone', 'الموبايل', 'tel', u?.phone)}
    ${u ? '' : input('username', 'اسم المستخدم', 'text', '', 'required autocomplete="off"')}
    ${input('password', u ? 'كلمة مرور جديدة (اختياري)' : 'كلمة المرور', 'password', '', `${u ? '' : 'required'} minlength="8" autocomplete="new-password"`)}
    ${select('role', 'نوع الحساب', [['staff', 'موظف'], ['customer', 'عميلة'], ['admin', 'مدير']], u?.role)}
    ${select('staffId', 'ملف الموظف (للحضور)', [['', '— بدون —'], ...S.data.staff.map(s => [s.id, s.name])], u?.staffId)}
    ${select('active', 'الحالة', [['yes', 'مفعّل'], ['no', 'موقوف']], u && !u.active ? 'no' : 'yes')}
    <button>${u ? 'حفظ التعديل' : 'إضافة'}</button>${u ? '<button type="button" class="sec" data-cancel>إلغاء</button>' : ''}</form>
    ${table(['الاسم', 'المستخدم', 'الموبايل', 'النوع', 'الحالة', ''], S.data.users.map(x => tr([esc(x.name), esc(x.username), esc(x.phone), roleNames[x.role], x.active ? '<span class="good">مفعّل</span>' : '<span class="low">موقوف</span>',
      `<button class="sec" data-edit="users:${x.id}">تعديل</button> ${x.id === S.me.id ? '' : `<button class="del" data-del="users/${x.id}">حذف</button>`}`])))}</div>`;
}
function report() {
  const d = S.data, inB = r => !reportBranch || r.branch === reportBranch;
  const books = d.bookings.filter(b => b.date === reportDate && inB(b));
  const done = books.filter(b => b.status === 'تم');
  const income = done.reduce((s, b) => s + (+d.services.find(x => x.name === b.service)?.price || 0), 0);
  return { books, done, income, att: d.attendance.filter(a => a.date === reportDate && inB(a)), low: d.stock.filter(s => +s.qty <= +s.min && inB(s)) };
}
const PAGES = {
  home: ['الرئيسية', 'admin staff customer', () => {
    if (role() === 'customer') return publicInfo();
    const d = S.data;
    const show = k => role() === 'admin' || S.menus.staff.includes(k);
    return `<div class="grid">${stat(d.branches.length, 'فروع')}${show('bookings') ? stat(d.bookings.filter(b => b.date === S.today && b.status !== 'ملغي').length, 'حجوزات اليوم') : ''}${show('attendance') ? stat(d.attendance.filter(a => a.date === S.today).length, 'حضور اليوم') : ''}${show('stock') ? stat(d.stock.filter(s => +s.qty <= +s.min).length, 'أصناف ناقصة') : ''}${show('complaints') ? stat(d.complaints.filter(c => c.status !== 'تم الحل').length, 'شكاوى مفتوحة') : ''}</div>`;
  }],
  users: ['المستخدمين', 'admin', usersPage],
  clients: ['العملاء', 'admin staff', () => crud('clients')],
  basics: ['الأساسيات', 'admin', () => crud('services') + crud('staff')],
  branches: ['قائمة الفروع', 'admin', () => crud('branches')],
  stock: ['المخازن', 'admin staff', () => crud('stock')],
  attendance: ['الحضور والانصراف', 'admin staff', () => {
    const d = S.data;
    const today = d.staff.map(e => {
      const a = d.attendance.find(x => x.staffId === e.id && x.date === S.today);
      const mine = role() === 'admin' || e.id === S.me.staffId;
      return tr([esc(e.name), esc(e.branch), `${esc(e.start)} - ${esc(e.end)}`,
        a ? `<span class="${a.in > e.start ? 'low' : 'good'}">${a.in}${a.in > e.start ? ' متأخر' : ''}</span>` : mine ? `<button data-in="${e.id}">تسجيل حضور</button>` : '—',
        a?.out || (a && mine ? `<button class="sec" data-out="${a.id}">تسجيل انصراف</button>` : '—')]);
    });
    return `<div class="card"><h3>اليوم (${S.today})</h3>${table(['الموظف', 'الفرع', 'المواعيد', 'حضر', 'انصرف'], today)}</div>
      <div class="card"><h3>السجل</h3>${table(['التاريخ', 'الموظف', 'الفرع', 'حضور', 'انصراف'], [...d.attendance].reverse().map(a => tr([a.date, esc(a.name), esc(a.branch), a.in, a.out || '—'])))}</div>`;
  }],
  cameras: ['كاميرات الفروع', 'admin staff', () => crud('cameras')],
  report: ['التقرير اليومي', 'admin staff', () => {
    const r = report(), n = S.data.notes.find(x => x.date === reportDate && x.branch === reportBranch);
    return `<div class="card"><div class="add grid">${input('rd', 'التاريخ', 'date', reportDate, 'id="rd"')}<label>الفرع<select id="rb"><option value="">كل الفروع</option>${S.data.branches.map(b => `<option ${b.name === reportBranch ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select></label></div>
      <div class="grid">${stat(r.books.length, 'إجمالي الحجوزات')}${stat(r.done.length, 'خدمات تمت')}${stat(r.income + ' ج.م', 'إيراد الخدمات')}${stat(r.att.length, 'موظفين حاضرين')}${stat(r.low.length, 'أصناف ناقصة')}</div>
      <label>ملاحظات اليوم<textarea id="note" rows="4">${esc(n?.text)}</textarea></label><p><button data-note>حفظ الملاحظات</button></p></div>`;
  }],
  bookings: ['الحجوزات', 'admin staff customer', () => crud('bookings')],
  courses: ['الكورسات', 'admin staff customer', () => `<div class="grid">${S.data.courses.map(c => stat(c.left, 'مقعد متاح: ' + c.name)).join('')}</div>` + (role() === 'admin' ? crud('courses') : '') + crud('trainees')],
  complaints: ['الشكاوى والمقترحات', 'admin staff customer', () => crud('complaints')],
  contact: ['اتصل بنا', 'admin staff customer', () => {
    const c = S.data.contact;
    const info = role() === 'admin'
      ? `<form class="add" data-form="contact">${input('phone', 'التليفون', 'tel', c.phone)}${input('email', 'البريد', 'email', c.email)}${input('address', 'العنوان', 'text', c.address)}<button>حفظ</button></form>`
      : `<p>التليفون: ${esc(c.phone)}<br>البريد: ${esc(c.email)}<br>${esc(c.address)}</p>`;
    const inbox = role() === 'customer' ? '' : `<div class="card"><h3>رسائل الزوار</h3>${table(['الاسم', 'الموبايل', 'الرسالة', ''], S.data.messages.map(m => tr([esc(m.name), esc(m.phone), esc(m.text), role() === 'admin' ? `<button class="del" data-del="messages-delete/${m.id}">حذف</button>` : ''])))}</div>`;
    return `<div class="card"><h3>بيانات التواصل</h3>${info}</div>${inbox}`;
  }],
  perms: ['صلاحيات القوائم', 'admin', () => `<form data-form="menus"><div class="two">${Object.entries(S.lists).map(([r, list]) => `<div class="card"><h3>قوائم ${roleNames[r]}</h3>${list.map(k => `<label class="check"><input type="checkbox" name="${r}.${k}" ${S.menus[r].includes(k) ? 'checked' : ''}> ${PAGES[k][0]}</label>`).join('')}</div>`).join('')}</div><p><button>حفظ الصلاحيات</button></p></form><p>الرئيسية وحسابي وتسجيل الخروج بيظهروا للجميع.</p>`],
  account: ['حسابي', 'admin staff customer', () => `<div class="card"><h3>تغيير كلمة المرور</h3><form class="add" data-form="password">${input('old', 'كلمة المرور الحالية', 'password')}${input('password', 'الجديدة', 'password', '', 'required minlength="8" autocomplete="new-password"')}<button>تغيير</button></form></div>`]
};

function render() {
  $('#home').hidden = !!S.me; $('#app').hidden = !S.me;
  // نفرّغ الجزء المخفي حتى لا تبقى بيانات حساب سابق في الصفحة
  if (!S.me) { $('nav').innerHTML = $('main').innerHTML = ''; $('#home').innerHTML = home(); return; }
  $('#home').innerHTML = '';
  const can = k => PAGES[k][1].includes(role()) && (role() === 'admin' || !S.lists[role()].includes(k) || S.menus[role()].includes(k));
  if (!can(page)) page = 'home';
  reportDate ||= S.today;
  $('nav').innerHTML = `<div class="logo">مودى بيوتى سنتر</div>` + Object.entries(PAGES).filter(([k]) => can(k)).map(([k, p]) => `<button data-page="${k}" ${k === page ? 'aria-current="page"' : ''}>${p[0]}</button>`).join('') + '<button data-logout>تسجيل الخروج</button>';
  $('main').innerHTML = `<h2>${PAGES[page][0]}</h2>` + PAGES[page][2]();
}

/* ---------- الأحداث ---------- */
document.addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target, kind = f.dataset.form, data = Object.fromEntries(new FormData(f));
  const button = $('button', f); button.disabled = true;
  let method = 'POST', url = kind;
  if (kind === 't' || kind === 'users') {
    url = kind === 't' ? 't/' + f.dataset.table : 'users';
    if (editing?.name === (f.dataset.table || 'users')) { method = 'PUT'; url += '/' + editing.id; }
  }
  if (kind === 'contact' || kind === 'menus') method = 'PUT';
  if (await call(method, url, data)) {
    if (['login', 'register', 'setup'].includes(kind)) page = 'home';
    editing = null; render(); toast(kind === 'messages' ? 'وصلتنا رسالتك' : 'تم');
  } else button.disabled = false; // البيانات المكتوبة تفضل في النموذج
});
document.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.page) { page = d.page; editing = null; await call('GET', 'data'); render(); scrollTo(0, 0); }
  else if ('logout' in d) { if (await call('POST', 'logout', {})) { page = 'home'; editing = null; await call('GET', 'data'); reportDate = reportBranch = ''; render(); } }
  else if ('cancel' in d) { editing = null; render(); }
  else if (d.edit) { const [name, id] = d.edit.split(':'); editing = { name, id }; render(); scrollTo(0, 0); }
  else if (d.del) {
    if (armed !== d.del) { armed = d.del; b.textContent = 'اضغط للتأكيد'; return; }
    armed = null;
    const cancel = d.del.startsWith('cancel/');
    if (await call(cancel ? 'POST' : 'DELETE', d.del, {})) { editing = null; render(); }
  }
  else if (d.in) { if (await call('POST', 'attendance', { staffId: d.in })) render(); }
  else if (d.out) { if (await call('POST', 'attendance/' + d.out, {})) render(); }
  else if ('note' in d) { if (await call('POST', 'notes', { date: reportDate, branch: reportBranch, text: $('#note').value })) toast('تم الحفظ'); }
});
document.addEventListener('change', e => {
  if (e.target.id === 'rd') { reportDate = e.target.value; render(); }
  if (e.target.id === 'rb') { reportBranch = e.target.value; render(); }
});
call('GET', 'data').then(ok => ok && render());

/* ---------- خروج تلقائي بعد ١٠ دقائق بدون استخدام ---------- */
let lastUse = Date.now();
['click', 'keydown', 'touchstart'].forEach(ev => document.addEventListener(ev, () => { lastUse = Date.now(); }, true));
setInterval(async () => {
  if (S.me && Date.now() - lastUse > 600000 && await call('POST', 'logout', {})) {
    page = 'home'; editing = null; await call('GET', 'data'); render(); toast('تم تسجيل الخروج لعدم الاستخدام');
  }
}, 15000);
