(function (global, document) {
  'use strict';

  const L = global.ManhajLibrary;
  const UI = global.ManhajUI;
  const Copy = global.ManhajAssistantCopy;
  const byId = id => document.getElementById(id);
  const app = byId('app');
  const screen = {
    library: byId('libraryView'), reader: byId('readerView'),
    search: byId('searchView'), saved: byId('savedView')
  };
  const navButtons = [...byId('bottomNav').querySelectorAll('[data-view]')];
  const PAGE_SIZE = 24;
  const SETTINGS_KEY = 'masael-settings';
  const SAVED_KEY = 'masael-saved';
  const viewStates = new Map();
  const rootRoutes = new Map();
  const cardEntries = new WeakMap();
  const knownQuestions = new Map();
  const bookNames = new Map();
  const fontChoices = new Set(['naskh', 'lotus', 'system']);
  const ids = /^[\w-]{1,120}$/;
  const format = L.arabicNumber;
  let catalogItems = [];
  let catalogReady = false;
  let route;
  let sequence = 0;
  let persistentHistory = true;
  let snackTimer;
  let searchTimer;
  let saved = loadSaved();
  let settings = loadSettings();
  let selectionText = '';

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function action(className, label, iconName, handler) {
    const button = element('button', className);
    button.type = 'button';
    if (iconName) button.append(UI.icon(iconName));
    if (label) button.append(document.createTextNode(label));
    if (handler) button.addEventListener('click', handler);
    return button;
  }

  function iconTile(name) {
    const tile = element('span', 'tile-icon');
    tile.setAttribute('aria-hidden', 'true');
    tile.append(UI.icon(name));
    return tile;
  }

  function status(container, { title, message, icon = 'library', loading = false, retry }) {
    const panel = element('div', 'status-panel');
    panel.setAttribute('role', 'status');
    if (loading) panel.append(element('span', 'spinner'));
    else panel.append(iconTile(icon));
    panel.append(element('strong', '', title));
    if (message) panel.append(element('p', '', message));
    if (retry) panel.append(action('button secondary', 'إعادة المحاولة', null, retry));
    container.replaceChildren(panel);
  }

  function fromStorage(key, fallback) {
    try { return JSON.parse(global.localStorage.getItem(key)) ?? fallback; }
    catch { return fallback; }
  }

  function store(key, value) {
    try { global.localStorage.setItem(key, JSON.stringify(value)); return true; }
    catch { return false; }
  }

  function loadSettings() {
    const stored = fromStorage(SETTINGS_KEY, {});
    const previous = typeof stored === 'object' && !Array.isArray(stored) ? stored : {};
    const zoom = Number(previous.zoom);
    return {
      ...previous,
      theme: previous.theme === 'dark' ? 'dark' : 'light',
      zoom: Number.isFinite(zoom) && zoom > 0 ? Math.max(.8, Math.min(1.8, zoom)) : .8,
      readingFont: fontChoices.has(previous.readingFont) ? previous.readingFont : 'naskh'
    };
  }

  function loadSaved() {
    const entries = fromStorage(SAVED_KEY, []);
    return new Set(Array.isArray(entries) ? entries.filter(id => typeof id === 'string' || typeof id === 'number').map(String) : []);
  }

  function applySettings() {
    const { theme, zoom, readingFont } = settings;
    const html = document.documentElement;
    html.dataset.theme = theme;
    html.dataset.font = readingFont;
    html.style.setProperty('--zoom', zoom);
    document.querySelector('meta[name="theme-color"]').content = theme === 'dark' ? '#101a16' : '#f7f8f2';
    const next = theme === 'dark' ? 'الوضع الفاتح' : 'الوضع الداكن';
    const icon = theme === 'dark' ? 'sun' : 'moon';
    byId('themeBtn').setAttribute('aria-label', next);
    byId('themeBtn').replaceChildren(UI.icon(icon));
    byId('readingThemeBtn').replaceChildren(UI.icon(icon), element('span', '', next));
    byId('zoomValue').textContent = format(Math.round(zoom * 100)) + '\u200e٪';
    byId('zoomOut').disabled = zoom <= .8;
    byId('zoomIn').disabled = zoom >= 1.8;
    byId('fontOptions').querySelectorAll('[data-font]').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.font === readingFont));
    });
  }

  function updateSettings(changes) {
    settings = { ...settings, ...changes };
    applySettings();
    if (!store(SETTINGS_KEY, settings)) snack('تُطبّق الإعدادات في هذه الجلسة.');
  }

  function toggleTheme() {
    updateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' });
  }

  function hideSnack() {
    global.clearTimeout(snackTimer);
    byId('snackbar').hidden = true;
    byId('snackbarAction').onclick = null;
  }

  function snack(message, undo) {
    global.clearTimeout(snackTimer);
    const bar = byId('snackbar');
    const button = byId('snackbarAction');
    byId('snackbarText').textContent = message;
    button.hidden = !undo;
    button.textContent = undo ? 'تراجع' : '';
    button.onclick = undo ? () => { hideSnack(); undo(); } : null;
    bar.hidden = false;
    snackTimer = global.setTimeout(hideSnack, undo ? 6200 : 2600);
  }

  function bookName(part) {
    return part ? (bookNames.get(part) || ('الكتاب ' + format(part))) : 'جميع الكتب';
  }

  function cover(part, className, lazy = true) {
    const img = element('img', className);
    img.src = 'covers/' + part + '.png';
    img.alt = '';
    img.loading = lazy ? 'lazy' : 'eager';
    img.decoding = 'async';
    img.draggable = false;
    img.addEventListener('error', () => img.replaceWith(UI.icon('library')), { once: true });
    return img;
  }

  let catalogJob;
  function ensureCatalog() {
    if (catalogReady) return Promise.resolve(catalogItems);
    if (catalogJob) return catalogJob;
    status(byId('catalogStatus'), { title: 'تُحمّل المكتبة…', loading: true });
    catalogJob = L.catalog().then(items => {
      catalogItems = items;
      for (const book of items) bookNames.set(book.id, format(book.name).replace(/ج(?=[٠-٩])/g, 'ج '));
      const tiles = items.map(book => {
        const button = action('book-tile', '', null, () => navigate('reader', { part: book.id }));
        button.dataset.part = book.id;
        const art = element('span', 'book-art');
        art.append(cover(book.id, 'book-image', Number(book.id) > 4));
        button.append(art, element('span', 'book-label', bookName(book.id)));
        return button;
      });
      byId('booksGrid').replaceChildren(...tiles);
      byId('allBooks').hidden = false;
      byId('bookCount').textContent = format(items.length) + ' كتابًا';
      byId('bookCount').hidden = false;
      byId('catalogStatus').replaceChildren();
      if (route?.view === 'search') updateScopeLabel(stateOf(route));
      catalogReady = true;
      return items;
    }).catch(error => {
      status(byId('catalogStatus'), {
        title: 'تعذر تحميل قائمة الكتب',
        message: 'يمكنك إعادة محاولة فتح المكتبة.',
        retry: () => ensureCatalog().catch(() => {})
      });
      throw error;
    }).finally(() => { catalogJob = null; });
    return catalogJob;
  }

  function makeRoute(view, fields = {}) {
    return { key: Date.now().toString(36) + '-' + (++sequence), view, ...fields };
  }

  function rootRoute(view) {
    if (!rootRoutes.has(view)) rootRoutes.set(view, makeRoute(view));
    return rootRoutes.get(view);
  }

  function stateOf(target) {
    if (!viewStates.has(target.key)) {
      viewStates.set(target.key, {
        scroll: 0, reader: null, start: 0, end: PAGE_SIZE, savedLimit: PAGE_SIZE,
        mode: 'text', queries: { text: target.initialQuery || '', number: '' },
        scope: target.part || '', searchVersion: 0, results: null
      });
      if (viewStates.size > 36) {
        const roots = new Set([...rootRoutes.values()].map(item => item.key));
        const oldest = [...viewStates.keys()].find(key => key !== target.key && !roots.has(key));
        if (oldest) viewStates.delete(oldest);
      }
    }
    return viewStates.get(target.key);
  }

  function routeURL() {
    const url = new URL(global.location.href);
    url.searchParams.delete('id');
    return url;
  }

  function writeRoute(target, replace = false, url = routeURL()) {
    try {
      global.history[replace ? 'replaceState' : 'pushState']({ manhajRoute: target }, '', url);
    } catch {
      persistentHistory = false;
    }
  }

  function navigate(view, fields = {}, { focusSearch = false, root = false } = {}) {
    const target = root ? rootRoute(view) : makeRoute(view, fields);
    if (route?.key !== target.key) {
      writeRoute(target);
      showRoute(target);
    }
    if (focusSearch) byId('query').focus({ preventScroll: true });
  }

  function back() {
    if (persistentHistory && global.history.state?.manhajRoute?.key === route.key && global.history.length > 1) {
      global.history.back();
    } else {
      showRoute(rootRoute('library'));
    }
  }

  function scrollBehavior() {
    return UI.reducedMotion() ? 'instant' : 'smooth';
  }

  function scrollToY(top) {
    global.scrollTo({ top, behavior: 'instant' });
  }

  function restoreScroll(target, state) {
    if (!state.scroll) return;
    if (route.key === target.key && global.scrollY !== state.scroll) {
      scrollToY(state.scroll);
    }
    if (global.scrollY !== state.scroll) {
      global.requestAnimationFrame(() => {
        if (route.key === target.key && global.scrollY !== state.scroll) scrollToY(state.scroll);
      });
    }
  }

  function updateBar() {
    const { view, nested } = route;
    const reader = view === 'reader';
    const state = stateOf(route);
    const heading = reader ? bookName(state.reader?.part ?? route.part)
      : { library: 'منهج النور', search: 'البحث', saved: 'المحفوظات' }[view];
    byId('barHeading').textContent = heading;
    byId('barSubtitle').textContent = reader ? 'القراءة' : 'المكتبة الفقهية';
    byId('backBtn').hidden = !reader && !nested;
    byId('appMark').hidden = view !== 'library';
    byId('themeBtn').hidden = reader;
    byId('tocBtn').hidden = !reader;
    byId('readerSearchBtn').hidden = !reader;
    byId('readingBtn').hidden = !reader;
    byId('bottomNav').hidden = reader || Boolean(nested);
    for (const button of navButtons) {
      if (button.dataset.view === view) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    }
  }

  function showRoute(target) {
    if (route && route.key !== target.key) stateOf(route).scroll = global.scrollY;
    global.clearTimeout(searchTimer);
    clearSelection();
    route = target;
    const state = stateOf(target);
    app.dataset.view = target.view;
    app.dataset.nested = String(Boolean(target.nested));
    for (const [name, node] of Object.entries(screen)) {
      node.hidden = name !== target.view;
      node.classList.remove('enter');
    }
    if (!state.scroll) screen[target.view].classList.add('enter');
    updateBar();
    if (!state.scroll) scrollToY(0);
    updateScrollChrome();
    if (target.view === 'library') {
      ensureCatalog().catch(() => {});
      restoreScroll(target, state);
    } else if (target.view === 'reader') {
      openReader(target, state);
    } else if (target.view === 'search') {
      presentSearch(target, state);
    } else {
      presentSaved(target, state);
    }
    if (document.activeElement === document.body) byId('barHeading').focus({ preventScroll: true });
  }

  global.addEventListener('popstate', event => {
    const target = event.state?.manhajRoute;
    if (target && Object.prototype.hasOwnProperty.call(screen, target.view) && target.key !== route?.key) showRoute(target);
  });

  function updateScrollChrome() {
    const y = global.scrollY;
    document.querySelector('.app-bar').classList.toggle('scrolled', y > 4);
    byId('toTop').hidden = y < 490;
  }

  function rememberQuestion(entry) {
    if (entry.type === 'q') knownQuestions.set(L.itemId(entry.item, entry.part), entry);
  }

  function matchesFor(query) {
    const aliases = {
      'ا': '[اأإآٱ]', 'ه': '[هة]', 'ي': '[يىئ]', 'و': '[وؤ]'
    };
    const marks = '[\\u0610-\\u061a\\u0640\\u064b-\\u065f\\u0670\\u06d6-\\u06ed]*';
    const terms = [...new Set(L.normalize(query).split(' ').filter(Boolean))]
      .sort((a, b) => b.length - a.length);
    if (!terms.length) return null;
    const pattern = terms.map(term => [...term].map(char => {
      if (/\d/.test(char)) return '[' + char + format(char) + '۰۱۲۳۴۵۶۷۸۹'[Number(char)] + ']';
      return aliases[char] || char;
    }).join(marks)).join('|');
    return new RegExp(pattern, 'giu');
  }

  function addText(parent, value, matches) {
    const text = String(value ?? '').replace(/\ufeff/g, '')
      .replace(/[\u0082\u0083]/g, mark => String.fromCharCode(0xf000 + mark.charCodeAt(0)));
    if (!matches) {
      parent.append(document.createTextNode(text));
      return;
    }
    let offset = 0;
    for (const match of text.matchAll(matches)) {
      if (match.index > offset) parent.append(document.createTextNode(text.slice(offset, match.index)));
      parent.append(element('mark', '', match[0]));
      offset = match.index + match[0].length;
    }
    if (offset < text.length) parent.append(document.createTextNode(text.slice(offset)));
  }

  const passageTags = new Set(['P', 'STRONG', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'SPAN', 'SUP', 'BR', 'B', 'EM', 'I', 'U', 'SUB', 'UL', 'OL', 'LI', 'BLOCKQUOTE']);
  const blockedTags = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'TEMPLATE', 'FORM']);
  const passageDocument = document.implementation.createHTMLDocument('');
  const passageClasses = ['ql-align-center', 'ql-align-right', 'ql-align-justify', 'ql-align-left', 'ql-direction-rtl'];

  function renderPassage(parent, markup, matches) {
    const template = passageDocument.createElement('template');
    template.innerHTML = String(markup || '');
    function append(node, destination) {
      if (node.nodeType === Node.TEXT_NODE) {
        addText(destination, node.nodeValue, matches);
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE || node.namespaceURI !== 'http://www.w3.org/1999/xhtml' ||
          blockedTags.has(node.tagName) || node.classList.contains('ql-cursor')) return;
      const safe = passageTags.has(node.tagName) ? element(node.tagName.toLowerCase()) : destination;
      if (safe !== destination) {
        for (const className of passageClasses) {
          if (node.classList.contains(className)) safe.classList.add(className);
        }
        if (node.style.color === 'red') safe.classList.add('text-emphasis');
        if (node.style.backgroundColor === 'yellow') safe.classList.add('text-highlight');
        if (node.style.backgroundColor === 'lime') safe.classList.add('text-highlight-green');
        if (node.style.fontSize === '1.5em') safe.classList.add('text-large');
        if (['left', 'right', 'center', 'justify'].includes(node.style.textAlign)) {
          safe.classList.add('ql-align-' + node.style.textAlign);
        }
        destination.append(safe);
      }
      for (const child of node.childNodes) append(child, safe);
    }
    for (const node of template.content.childNodes) append(node, parent);
  }

  function entryAction(kind, label, iconName) {
    const button = action('icon-button', '', iconName);
    button.dataset.action = kind;
    button.setAttribute('aria-label', label);
    button.title = label;
    return button;
  }

  function setSaveButton(button, active) {
    const label = active ? 'إزالة من المحفوظات' : 'حفظ المسألة';
    button.setAttribute('aria-pressed', String(active));
    button.setAttribute('aria-label', label);
    button.title = label;
  }

  function makeEntry(entry, { matches = null, showBook = false, showLocation = false, alsoIn = [] } = {}) {
    const { type, item, part } = entry;
    if (type === 'h' || type === 'b') {
      const heading = element('h3', 'entry-heading', type === 'h' ? format(L.displayHeadingTitle(item.title)) : bookName(part));
      if (type === 'h') heading.dataset.heading = String(item.id);
      return heading;
    }

    const card = element('article', 'entry-card card');
    card.tabIndex = -1;
    cardEntries.set(card, entry);
    card.dataset.id = type === 'q' ? L.itemId(item, part) : String(item.id);
    card.dataset.part = part;
    card.dataset.kind = type;
    const top = element('div', 'entry-top');
    if (type === 'q') {
      rememberQuestion(entry);
      top.append(element('span', 'entry-number', 'مسألة ' + format(L.displayOrder(item))));
      const controls = element('div', 'entry-actions');
      const saveButton = entryAction('save', 'حفظ المسألة', 'save');
      setSaveButton(saveButton, saved.has(L.itemId(item, part)));
      controls.append(
        entryAction('copy', 'نسخ المسألة', 'copy'),
        saveButton,
        entryAction('explain', 'شرح المسألة', 'spark')
      );
      top.append(controls);
    } else {
      top.append(element('span', 'entry-number', 'نص من الكتاب'));
    }
    card.append(top);
    if (showBook) {
      const label = element('p', 'entry-book');
      label.append(UI.icon('library'), document.createTextNode(bookName(part)));
      card.append(label);
    }
    if (type === 'q') {
      for (const pair of L.pairs(item)) {
        const group = element('div', 'qa-pair');
        const q = element('div', 'reading-text qtext');
        const a = element('div', 'reading-text abox');
        addText(q, pair.q, matches);
        addText(a, pair.a, matches);
        if (pair.q) group.append(q);
        if (pair.a) group.append(a);
        card.append(group);
      }
    } else {
      const body = element('div', 'reading-text passage');
      renderPassage(body, item.content, matches);
      card.append(body);
    }
    if (String(item.footnotes || '').trim()) {
      const notes = element('div', 'footnotes');
      const text = element('p', 'reading-text');
      addText(text, item.footnotes, matches);
      notes.append(element('h3', '', 'الهوامش'), text);
      card.append(notes);
    }
    if (type === 'q' && alsoIn.length) {
      const dups = element('div', 'entry-duplicates');
      dups.append(element('p', 'entry-duplicates-title', 'وردت بنفس السؤال والجواب حرفيًا أيضًا في:'));
      const list = element('div', 'entry-duplicates-list');
      for (const other of alsoIn) {
        const chip = action('dup-chip', '', 'library', () => locateEntry(other));
        chip.append(document.createTextNode(bookName(other.part) + ' — مسألة ' + format(L.issueNumber(other.item))));
        list.append(chip);
      }
      dups.append(list);
      card.append(dups);
    }
    if (showLocation) {
      const location = action('button secondary entry-location', 'موضعه في الكتاب', 'library');
      location.dataset.action = 'locate';
      card.append(location);
    }
    return card;
  }

  function renderEntries(container, entries, options, append = false) {
    const fragment = document.createDocumentFragment();
    for (const entry of entries) fragment.append(makeEntry(entry, options));
    if (append) container.append(fragment);
    else container.replaceChildren(fragment);
  }

  async function readerData(target) {
    await ensureCatalog();
    let volumes = await L.collection(target.part || '');
    let part = target.part || '';
    if (target.item && !part) {
      const volume = volumes.find(book => book.qEntries.some(entry => L.itemId(entry.item, entry.part) === target.item));
      if (volume) { part = volume.id; volumes = [volume]; }
    }
    let heading = null;
    let entries;
    if (target.heading && volumes.length === 1) {
      const volume = volumes[0];
      heading = volume.hEntries.find(entry => String(entry.item.id) === target.heading);
      if (heading) entries = [heading, ...volume.headingGroups.get(target.heading)];
    }
    if (!entries) {
      entries = part ? volumes[0].entries : volumes.flatMap(volume => [
        { type: 'b', part: volume.id }, ...volume.entries
      ]);
    }
    const questionCount = entries.filter(entry => entry.type === 'q').length;
    const textCount = entries.filter(entry => entry.type === 't').length;
    return { entries, part, heading, questionCount, textCount };
  }

  async function openReader(target, state) {
    const list = byId('readerItems');
    const serial = (state.readerSerial || 0) + 1;
    state.readerSerial = serial;
    byId('readerTitle').textContent = bookName(state.reader?.part ?? target.part);
    byId('readerKicker').textContent = 'قراءة في المكتبة';
    byId('readerMeta').textContent = '';
    byId('readerCover').replaceChildren(target.part ? cover(target.part, '', false) : UI.icon('library'));
    byId('fullBookBtn').hidden = true;
    byId('readerPrev').hidden = true;
    byId('readerPages').hidden = true;
    const isActive = () => route.key === target.key && serial === state.readerSerial;
    try {
      let jump = -1;
      if (!state.reader) {
        status(list, { title: 'يُفتح الكتاب…', loading: true });
        const data = await readerData(target);
        if (!isActive()) return;
        state.reader = data;
        if (target.item) {
          jump = data.entries.findIndex(entry => entry.type !== 'h' && entry.type !== 'b' &&
            String(entry.type === 'q' ? L.itemId(entry.item, entry.part) : entry.item.id) === target.item);
          if (jump >= 0) {
            state.start = Math.max(0, jump - 4);
            state.end = state.start + PAGE_SIZE;
          } else {
            snack('تعذر العثور على المسألة المرتبطة بهذا الرابط.');
          }
        }
      }
      if (!isActive()) return;
      const data = state.reader;
      byId('readerCover').replaceChildren(data.part ? cover(data.part, '', false) : UI.icon('grid'));
      byId('readerKicker').textContent = data.heading ? bookName(data.part) : 'قراءة في المكتبة';
      byId('readerTitle').textContent = data.heading ? format(L.displayHeadingTitle(data.heading.item.title)) : bookName(data.part);
      byId('readerMeta').textContent = format(data.questionCount) + ' مسألة' +
        (data.textCount ? '  ·  ' + format(data.textCount) + ' نصًا' : '');
      byId('fullBookBtn').hidden = !data.heading;
      updateBar();
      if (data.entries.length) {
        renderEntries(list, data.entries.slice(state.start, state.end), { showBook: !data.part });
      } else {
        status(list, { title: 'لا توجد مواد للعرض في هذا الموضع.' });
      }
      updateReaderPagination(state);
      if (jump >= 0) {
        global.requestAnimationFrame(() => {
          if (!isActive()) return;
          const card = list.children[jump - state.start];
          if (!card) return;
          card.focus({ preventScroll: true });
          card.scrollIntoView({ block: 'start', behavior: 'instant' });
          card.classList.add('jump-target');
          global.setTimeout(() => card.classList.remove('jump-target'), 1450);
        });
      } else {
        restoreScroll(target, state);
      }
    } catch {
      if (isActive()) status(list, {
        title: 'تعذر فتح محتوى الكتاب',
        message: 'يمكن إعادة المحاولة من هنا.',
        retry: () => openReader(target, state)
      });
    }
  }

  function updateReaderPagination(state) {
    const total = state.reader.entries.length;
    byId('readerPrev').hidden = state.start === 0;
    byId('readerPages').hidden = total === 0;
    byId('readerMore').hidden = state.end >= total;
    byId('readerCounter').textContent = total
      ? 'عرض ' + format(state.start + 1) + '–' + format(Math.min(state.end, total)) + ' من ' + format(total) : '';
  }

  function extendReader(earlier) {
    const state = stateOf(route);
    if (!state.reader) return;
    const { entries, part } = state.reader;
    const list = byId('readerItems');
    const options = { showBook: !part };
    if (earlier) {
      const next = Math.max(0, state.start - PAGE_SIZE);
      const anchor = list.firstElementChild;
      const beforeTop = anchor ? anchor.getBoundingClientRect().top : 0;
      const fragment = document.createDocumentFragment();
      for (const entry of entries.slice(next, state.start)) fragment.append(makeEntry(entry, options));
      list.prepend(fragment);
      state.start = next;
      if (anchor) global.scrollBy(0, anchor.getBoundingClientRect().top - beforeTop);
    } else {
      const end = Math.min(state.end + PAGE_SIZE, entries.length);
      const y = global.scrollY;
      renderEntries(list, entries.slice(state.end, end), options, true);
      state.end = end;
      scrollToY(y);
    }
    updateReaderPagination(state);
  }

  let searchWorker;
  let searchWorkerFailed = false;
  let workerSequence = 0;
  const pendingSearches = new Map();

  function runWorkerFallback(job) {
    if (job.action === 'duplicates') {
      return L.verbatimDuplicates().then(byIdMap => [...byIdMap.entries()]);
    }
    if (job.action === 'resolveIds') {
      const wanted = new Set(job.ids || []);
      return L.collection('').then(volumes => {
        const found = [];
        for (const volume of volumes) {
          for (const entry of volume.qEntries) {
            const eid = L.itemId(entry.item, entry.part);
            if (wanted.has(eid)) found.push([eid, entry]);
          }
        }
        return found;
      });
    }
    return L.search(job.criteria);
  }

  function disableSearchWorker() {
    searchWorker?.terminate();
    searchWorker = null;
    searchWorkerFailed = true;
    for (const job of pendingSearches.values()) runWorkerFallback(job).then(job.resolve, job.reject);
    pendingSearches.clear();
  }

  function callWorker(payload) {
    if (searchWorkerFailed || !global.Worker) return runWorkerFallback(payload);
    if (!searchWorker) {
      try {
        searchWorker = new Worker('./library-search-worker.js');
        searchWorker.onmessage = ({ data }) => {
          const job = pendingSearches.get(data.id);
          if (!job) return;
          pendingSearches.delete(data.id);
          if (data.error) job.reject(new Error(data.error));
          else job.resolve(data.result);
        };
        searchWorker.onerror = disableSearchWorker;
      } catch {
        disableSearchWorker();
        return runWorkerFallback(payload);
      }
    }
    return new Promise((resolve, reject) => {
      const id = ++workerSequence;
      pendingSearches.set(id, { resolve, reject, ...payload });
      try { searchWorker.postMessage({ id, ...payload }); }
      catch { disableSearchWorker(); }
    });
  }

  function find(criteria) {
    return callWorker({ criteria });
  }

  function currentCriteria(state) {
    return { query: state.queries[state.mode], mode: state.mode, part: state.scope };
  }

  function resultKey(state) {
    return JSON.stringify(currentCriteria(state));
  }

  const scopeTrigger = byId('searchScope');
  const scopeDialog = byId('scopeDialog');
  const scopeFilter = byId('scopeFilter');
  const scopeList = byId('scopeList');

  function updateScopeLabel(state) {
    byId('searchScopeValue').textContent = bookName(state.scope);
  }

  function renderScopeList(revealSelection = false) {
    const target = route;
    const state = stateOf(target);
    const terms = L.normalize(scopeFilter.value).split(' ').filter(Boolean);
    const parts = ['', ...catalogItems.map(book => book.id)].filter(part => {
      const name = L.normalize(bookName(part));
      return terms.every(term => name.includes(term));
    });
    if (!parts.length) {
      status(scopeList, { title: 'لا توجد كتب بهذا الاسم', icon: 'search' });
      return;
    }

    let selected;
    scopeList.replaceChildren(...parts.map(part => {
      const active = part === state.scope;
      const option = action('scope-option', '', null, () => {
        UI.closeDialog(scopeDialog, () => {
          if (route.key !== target.key || state.scope === part) return;
          state.scope = part;
          updateScopeLabel(state);
          startSearch(false);
        });
      });
      option.setAttribute('aria-pressed', String(active));
      option.append(iconTile(part ? 'library' : 'grid'), element('span', 'scope-name', bookName(part)));
      if (active) {
        selected = option;
        option.append(UI.icon('check'));
      }
      return option;
    }));
    scopeList.scrollTop = revealSelection && selected
      ? Math.max(0, selected.offsetTop - (scopeList.clientHeight - selected.offsetHeight) / 2) : 0;
  }

  async function loadScopeList() {
    if (catalogReady) {
      scopeFilter.disabled = false;
      renderScopeList(true);
      return;
    }
    scopeFilter.disabled = true;
    status(scopeList, { title: 'تُحمّل قائمة الكتب…', loading: true });
    try {
      await ensureCatalog();
      if (!scopeDialog.open) return;
      scopeFilter.disabled = false;
      renderScopeList(true);
    } catch {
      if (scopeDialog.open) status(scopeList, {
        title: 'تعذر تحميل قائمة الكتب', retry: loadScopeList
      });
    }
  }

  function openScope() {
    scopeFilter.value = '';
    scopeTrigger.focus({ preventScroll: true });
    UI.openDialog(scopeDialog, () => scopeTrigger.setAttribute('aria-expanded', 'false'));
    scopeTrigger.setAttribute('aria-expanded', 'true');
    loadScopeList();
  }

  function applySearchInputs(state) {
    const number = state.mode === 'number';
    const field = byId('query');
    field.type = number ? 'text' : 'search';
    field.inputMode = number ? 'numeric' : 'search';
    if (number) field.setAttribute('pattern', '[0-9]*');
    else field.removeAttribute('pattern');
    field.maxLength = number ? 8 : 160;
    field.placeholder = number ? 'أدخل رقم المسألة' : 'ابحث في المسائل والنصوص';
    field.setAttribute('aria-label', field.placeholder);
    field.value = state.queries[state.mode];
    byId('clearQuery').hidden = field.value.length === 0;
    updateScopeLabel(state);
    byId('searchHint').textContent = number
      ? 'اكتب رقم المسألة كما يظهر في الكتاب. يمكنك استخدام الأرقام العربية أو الغربية.'
      : 'يشمل البحث الأسئلة والأجوبة والنصوص والهوامش.';
    byId('searchTopics').hidden = number;
    screen.search.querySelectorAll('[data-mode]').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.mode === state.mode));
    });
  }

  let dupMap = null;
  let dupJob = null;
  function ensureDupMap() {
    if (dupMap || dupJob || !L.verbatimDuplicates) return;
    dupJob = callWorker({ action: 'duplicates' }).then(pairs => {
      dupMap = new Map(pairs);
      if (route?.view === 'search') {
        const state = stateOf(route);
        if (state.results) updateSearchResults(state, state.results.entries, false);
      }
    }).catch(() => {}).finally(() => { dupJob = null; });
  }

  function groupedResults(entries) {
    if (!dupMap) return entries.map(entry => ({ entry, alsoIn: [] }));
    const seen = new Set();
    const list = [];
    for (const entry of entries) {
      if (entry.type === 'q') {
        const group = dupMap.get(L.itemId(entry.item, entry.part));
        if (group && group.entries.length > 1) {
          if (seen.has(group)) continue;
          seen.add(group);
          const selfId = L.itemId(entry.item, entry.part);
          list.push({
            entry,
            alsoIn: group.entries.filter(other => L.itemId(other.item, other.part) !== selfId)
          });
          continue;
        }
      }
      list.push({ entry, alsoIn: [] });
    }
    return list;
  }

  function updateSearchResults(state, entries, append) {
    const { total, fallback } = state.results;
    const list = byId('searchItems');
    const meta = byId('searchMeta');
    const query = state.queries[state.mode];
    byId('searchIntro').hidden = true;
    byId('searchPages').hidden = state.results.entries.length >= total;
    byId('searchMore').disabled = false;
    if (!total) {
      meta.textContent = '';
      status(list, {
        title: 'لا توجد نتائج مطابقة',
        message: state.scope ? 'جرّب عبارة أخرى أو وسّع نطاق البحث إلى جميع الكتب.' : 'جرّب كلمات أقل أو تحقق من رقم المسألة.',
        icon: 'search'
      });
      return;
    }
    const matches = state.mode === 'text' ? matchesFor(query) : null;
    const fragment = document.createDocumentFragment();
    if (append && entries.length && entries.length < state.results.entries.length) {
      const priorCount = state.results.entries.length - entries.length;
      const seenGroups = new Set();
      if (dupMap) {
        for (const prev of state.results.entries.slice(0, priorCount)) {
          if (prev.type === 'q') {
            const g = dupMap.get(L.itemId(prev.item, prev.part));
            if (g && g.entries.length > 1) seenGroups.add(g);
          }
        }
      }
      for (const grouped of groupedResults(entries)) {
        if (grouped.entry.type === 'q' && dupMap) {
          const g = dupMap.get(L.itemId(grouped.entry.item, grouped.entry.part));
          if (g && seenGroups.has(g)) continue;
          if (g) seenGroups.add(g);
        }
        fragment.append(makeEntry(grouped.entry, {
          matches,
          showBook: true,
          showLocation: true,
          alsoIn: grouped.alsoIn
        }));
      }
      list.append(fragment);
    } else {
      for (const grouped of groupedResults(state.results.entries)) {
        fragment.append(makeEntry(grouped.entry, {
          matches,
          showBook: true,
          showLocation: true,
          alsoIn: grouped.alsoIn
        }));
      }
      list.replaceChildren(fragment);
    }
    const shownCount = list.children.length;
    const rawCount = state.results.entries.length;
    meta.textContent = (shownCount < rawCount
      ? 'عرض ' + format(shownCount) + ' بطاقة (من أصل ' + format(rawCount) + ' نتيجة من ' + format(total) + ')'
      : 'عرض ' + format(shownCount) + ' من ' + format(total)) +
      (fallback ? '  ·  مطابقة حسب ترتيب المسألة داخل الكتاب' : '');
  }

  async function runSearch(target, state, version, append = false) {
    const criteria = currentCriteria(state);
    const key = resultKey(state);
    const offset = append ? state.results.entries.length : 0;
    try {
      const data = await find({ ...criteria, offset, limit: PAGE_SIZE });
      if (route.key !== target.key || state.searchVersion !== version) return;
      state.results = {
        ...data, key, entries: append ? [...state.results.entries, ...data.entries] : data.entries
      };
      updateSearchResults(state, data.entries, append);
      if (!append) restoreScroll(target, state);
    } catch {
      if (route.key !== target.key || state.searchVersion !== version) return;
      byId('searchMeta').textContent = '';
      byId('searchPages').hidden = true;
      status(byId('searchItems'), {
        title: 'تعذر إكمال البحث',
        message: 'أعد المحاولة لاسترجاع نصوص المكتبة.',
        icon: 'search',
        retry: () => startSearch(false)
      });
    }
  }

  function startSearch(debounce, keepScroll = false) {
    global.clearTimeout(searchTimer);
    const target = route;
    const state = stateOf(target);
    if (!keepScroll) state.scroll = 0;
    const version = ++state.searchVersion;
    const value = state.queries[state.mode];
    byId('clearQuery').hidden = !value;
    byId('searchMeta').textContent = '';
    byId('searchPages').hidden = true;
    const hasTerms = state.mode === 'number' ? /\d/.test(L.digits(value)) : Boolean(L.normalize(value));
    byId('searchIntro').hidden = hasTerms;
    if (!hasTerms) {
      state.results = null;
      byId('searchItems').replaceChildren();
      return;
    }
    ensureDupMap();
    status(byId('searchItems'), { title: 'يجري البحث في المكتبة…', loading: true });
    if (debounce) searchTimer = global.setTimeout(() => runSearch(target, state, version), 240);
    else runSearch(target, state, version);
  }

  function presentSearch(target, state) {
    applySearchInputs(state);
    ensureCatalog().catch(() => {});
    if (state.results?.key === resultKey(state)) {
      updateSearchResults(state, state.results.entries, false);
      restoreScroll(target, state);
    } else {
      startSearch(false, true);
    }
  }

  function editQuery(value, debounce = true) {
    const state = stateOf(route);
    const field = byId('query');
    const input = state.mode === 'number'
      ? format(L.digits(value).replace(/\D/g, '').slice(0, 8))
      : value.slice(0, 160);
    if (field.value !== input) {
      const caret = field.selectionStart;
      field.value = input;
      if (state.mode === 'number' && caret !== null) {
        const position = L.digits(value.slice(0, caret)).replace(/\D/g, '').length;
        field.setSelectionRange(position, position);
      }
    }
    state.queries[state.mode] = input;
    startSearch(debounce);
  }

  function updateSavedBadge() {
    const badge = byId('savedCount');
    badge.textContent = saved.size > 99 ? '٩٩+' : format(saved.size);
    badge.hidden = !saved.size;
  }

  async function loadSavedEntries() {
    const missing = [...saved].filter(id => !knownQuestions.has(id));
    if (missing.length) {
      const resolved = await callWorker({ action: 'resolveIds', ids: missing });
      for (const [id, entry] of resolved) knownQuestions.set(id, entry);
    }
    return [...saved].reverse().map(id => knownQuestions.get(id)).filter(Boolean);
  }

  let savedSerial = 0;
  async function presentSaved(target, state, restore = true) {
    const list = byId('savedItems');
    const serial = ++savedSerial;
    const isActive = () => route.key === target.key && serial === savedSerial;
    const y = global.scrollY;
    byId('clearSaved').hidden = !saved.size;
    byId('savedPages').hidden = true;
    byId('savedTitle').textContent = 'المسائل المحفوظة' + (saved.size ? ' (' + format(saved.size) + ')' : '');
    try {
      if ([...saved].some(id => !knownQuestions.has(id))) {
        status(list, { title: 'تُحمّل المحفوظات…', loading: true });
      }
      const entries = await loadSavedEntries();
      if (!isActive()) return;
      if (entries.length) {
        renderEntries(list, entries.slice(0, state.savedLimit), { showBook: true, showLocation: true });
        byId('savedPages').hidden = state.savedLimit >= entries.length;
      } else {
        status(list, {
          title: 'لا توجد مسائل محفوظة',
          message: saved.size ? 'قد تكون هذه المحفوظات من إصدار آخر للمكتبة.' : 'اضغط أيقونة الحفظ على أي مسألة لتجدها هنا.',
          icon: 'save'
        });
      }
      if (restore) restoreScroll(target, state);
      else scrollToY(y);
    } catch {
      if (isActive()) status(list, {
        title: 'تعذر تحميل المحفوظات', icon: 'save',
        retry: () => presentSaved(target, state)
      });
    }
  }

  function refreshSaved() {
    updateSavedBadge();
    for (const button of app.querySelectorAll('[data-action="save"]')) {
      setSaveButton(button, saved.has(button.closest('.entry-card').dataset.id));
    }
    if (route.view === 'saved') presentSaved(route, stateOf(route), false);
  }

  function updateSaved(id, add) {
    if (add) saved.add(id);
    else saved.delete(id);
    const persisted = store(SAVED_KEY, [...saved]);
    refreshSaved();
    return persisted;
  }

  function toggleSaved(entry) {
    const id = L.itemId(entry.item, entry.part);
    const add = !saved.has(id);
    const persisted = updateSaved(id, add);
    const undo = add ? null : () => {
      const restored = updateSaved(id, true);
      snack(restored ? 'أُعيدت المسألة إلى المحفوظات.' : 'أُعيدت المسألة لهذه الجلسة.');
    };
    if (!persisted) snack('تغيّرت المحفوظات لهذه الجلسة.', undo);
    else snack(add ? 'أُضيفت المسألة إلى المحفوظات.' : 'أُزيلت المسألة من المحفوظات.', undo);
  }

  function formatQuestion(entry) {
    const item = entry.item;
    const body = L.pairs(item).map(pair => [
      pair.q ? 'السؤال: ' + L.plainText(pair.q) : '',
      pair.a ? 'الجواب: ' + L.plainText(pair.a) : ''
    ].filter(Boolean).join('\n\n')).filter(Boolean);
    if (item.footnotes) body.push('الهوامش\n' + L.plainText(item.footnotes));
    return body.join('\n\n');
  }

  async function copyQuestion(entry, button) {
    try {
      await Copy.copyText(formatQuestion(entry));
      button.replaceChildren(UI.icon('check'));
      global.setTimeout(() => button.replaceChildren(UI.icon('copy')), 1400);
      snack('نُسخت المسألة.');
    } catch {
      snack('تعذر نسخ المسألة.');
    }
  }

  function locateEntry(entry) {
    navigate('reader', {
      part: entry.part,
      item: entry.type === 'q' ? L.itemId(entry.item, entry.part) : String(entry.item.id)
    });
  }

  app.addEventListener('click', event => {
    const button = event.target.closest?.('[data-action]');
    const entry = button && cardEntries.get(button.closest('.entry-card'));
    if (!entry) return;
    switch (button.dataset.action) {
      case 'save': toggleSaved(entry); break;
      case 'copy': copyQuestion(entry, button); break;
      case 'locate': locateEntry(entry); break;
      case 'explain':
        global.ManhajAIExplain.openCard({
          pairs: L.pairs(entry.item), footnotes: String(entry.item.footnotes || '')
        }, bookName(entry.part) + '  ·  مسألة ' + format(L.displayOrder(entry.item)));
        break;
    }
  });

  const tocDialog = byId('tocDialog');
  const tocFilter = byId('tocFilter');
  let tocVersion = 0;
  let tocRoot = '';
  let tocRows = [];

  function showTocRows() {
    const list = byId('tocList');
    const needle = L.normalize(tocFilter.value);
    const rows = tocRows.filter(row => L.normalize(row.label).includes(needle));
    if (!rows.length) {
      status(list, { title: needle ? 'لا توجد عناوين مطابقة' : 'لا توجد عناوين مفهرسة لهذا الكتاب.', icon: 'toc' });
      return;
    }
    const currentHeading = route.heading;
    list.replaceChildren(...rows.map(row => {
      const button = action('toc-row', '', null, row.select);
      button.append(element('span', '', row.label));
      if (row.count !== undefined) button.append(element('span', 'meta-chip', format(row.count)));
      else button.append(UI.icon('next'));
      if (row.id && row.id === currentHeading) button.setAttribute('aria-current', 'true');
      return button;
    }));
    list.scrollTop = 0;
  }

  async function setTocPart(part) {
    const serial = ++tocVersion;
    const list = byId('tocList');
    tocRows = [];
    tocFilter.disabled = true;
    tocFilter.value = '';
    byId('tocBack').hidden = !part || Boolean(tocRoot);
    byId('tocTitle').textContent = part ? 'فهرس ' + bookName(part) : 'فهرس الكتب';
    status(list, { title: 'يُحمّل الفهرس…', icon: 'toc', loading: true });
    try {
      if (part) {
        const volume = await L.book(part);
        if (!tocDialog.open || serial !== tocVersion) return;
        const displayed = volume.hEntries.map(({ item }) => L.displayHeadingTitle(item.title));
        const titleCounts = new Map();
        for (const title of displayed) titleCounts.set(title, (titleCounts.get(title) ?? 0) + 1);
        tocRows = volume.hEntries.map(({ item }, index) => {
          const id = String(item.id);
          let label = displayed[index];
          if (titleCounts.get(label) > 1) {
            const orders = (volume.headingGroups.get(id) ?? [])
              .filter(entry => entry.type === 'q')
              .map(entry => entry.item.order)
              .filter(order => order !== undefined && order !== null && order !== '');
            if (orders.length) label += L.headingRangeSuffix(orders[0], orders[orders.length - 1]);
          }
          return {
            id, label: format(label), count: volume.headingGroups.get(id).length,
            select: () => UI.closeDialog(tocDialog, () => navigate('reader', { part, heading: id }))
          };
        });
      } else {
        const volumes = await ensureCatalog();
        if (!tocDialog.open || serial !== tocVersion) return;
        tocRows = volumes.map(book => ({
          label: bookName(book.id),
          select: () => setTocPart(book.id)
        }));
      }
      tocFilter.disabled = false;
      showTocRows();
    } catch {
      if (tocDialog.open && serial === tocVersion) status(list, {
        title: 'تعذر تحميل الفهرس', icon: 'toc', retry: () => setTocPart(part)
      });
    }
  }

  function openToc() {
    tocRoot = stateOf(route).reader?.part ?? route.part ?? '';
    UI.openDialog(tocDialog, () => { tocVersion++; });
    setTocPart(tocRoot);
  }

  const selectionTools = byId('selectionTools');
  let selectionFrame = 0;

  function clearSelection() {
    selectionTools.hidden = true;
    if (selectionText) document.getSelection()?.removeAllRanges();
    selectionText = '';
  }

  function updateSelection() {
    selectionFrame = 0;
    const selection = document.getSelection();
    const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
    const text = selection?.toString().trim();
    const start = range?.startContainer.parentElement;
    const end = range?.endContainer.parentElement;
    if (!text || !start?.closest('.entry-card .reading-text') ||
        !end?.closest('.entry-card .reading-text') || document.documentElement.classList.contains('overlay-open')) {
      selectionText = '';
      selectionTools.hidden = true;
      return;
    }
    const box = range.getBoundingClientRect();
    const viewport = global.visualViewport;
    const left = viewport?.offsetLeft || 0;
    const top = viewport?.offsetTop || 0;
    const width = viewport?.width || global.innerWidth;
    const height = viewport?.height || global.innerHeight;
    const bar = byId('bottomNav').getBoundingClientRect().height;
    const limitTop = Math.max(top, document.querySelector('.app-bar').getBoundingClientRect().bottom);
    const limitBottom = top + height - bar;
    selectionText = text;
    if (box.bottom < limitTop || box.top > limitBottom) {
      selectionTools.hidden = true;
      return;
    }
    selectionTools.hidden = false;
    const tools = selectionTools.getBoundingClientRect();
    const x = Math.max(left + 7, Math.min(box.left + box.width / 2 - tools.width / 2, left + width - tools.width - 7));
    const preferredY = box.top - tools.height - 7;
    const y = Math.max(limitTop + 4, Math.min(preferredY >= limitTop ? preferredY : box.bottom + 7, limitBottom - tools.height - 4));
    selectionTools.style.left = x + 'px';
    selectionTools.style.top = y + 'px';
  }

  function scheduleSelection() {
    const sel = document.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) {
      if (selectionText || !selectionTools.hidden) {
        selectionText = '';
        selectionTools.hidden = true;
      }
      return;
    }
    if (document.documentElement.classList.contains('overlay-open')) return;
    if (!selectionFrame) selectionFrame = global.requestAnimationFrame(updateSelection);
  }

  function wire() {
    navButtons.forEach(button => button.addEventListener('click', () => navigate(button.dataset.view, {}, { root: true })));
    byId('allBooks').addEventListener('click', () => navigate('reader', { part: '' }));
    byId('homeSearchCard').addEventListener('click', () => navigate('search', {}, { focusSearch: true, root: true }));
    byId('backBtn').addEventListener('click', back);
    byId('readerSearchBtn').addEventListener('click', () => navigate('search', {
      part: stateOf(route).reader?.part ?? route.part ?? '', nested: true
    }, { focusSearch: true }));
    byId('fullBookBtn').addEventListener('click', () => navigate('reader', { part: stateOf(route).reader.part }));
    byId('readerMore').addEventListener('click', () => extendReader(false));
    byId('readerPrev').addEventListener('click', () => extendReader(true));
    byId('tocBtn').addEventListener('click', openToc);
    byId('tocBack').addEventListener('click', () => setTocPart(''));
    tocFilter.addEventListener('input', showTocRows);

    const settingsDialog = byId('readingDialog');
    byId('readingBtn').addEventListener('click', () => UI.openDialog(settingsDialog));
    byId('themeBtn').addEventListener('click', toggleTheme);
    byId('readingThemeBtn').addEventListener('click', toggleTheme);
    byId('aboutBtn').addEventListener('click', () => UI.openDialog(byId('aboutDialog')));
    byId('zoomIn').addEventListener('click', () => updateSettings({ zoom: Math.min(1.8, Math.round(settings.zoom * 10 + 1) / 10) }));
    byId('zoomOut').addEventListener('click', () => updateSettings({ zoom: Math.max(.8, Math.round(settings.zoom * 10 - 1) / 10) }));
    byId('fontOptions').addEventListener('click', event => {
      const font = event.target.closest('[data-font]')?.dataset.font;
      if (fontChoices.has(font)) updateSettings({ readingFont: font });
    });

    const query = byId('query');
    query.addEventListener('focus', () => app.classList.add('search-focused'));
    query.addEventListener('blur', () => app.classList.remove('search-focused'));
    query.addEventListener('input', event => { if (!event.isComposing) editQuery(query.value); });
    query.addEventListener('compositionend', () => editQuery(query.value));
    byId('searchForm').addEventListener('submit', event => {
      event.preventDefault();
      query.blur();
      editQuery(query.value, false);
    });
    byId('clearQuery').addEventListener('click', () => { editQuery('', false); query.focus(); });
    scopeTrigger.addEventListener('click', openScope);
    scopeFilter.addEventListener('input', () => renderScopeList());
    screen.search.querySelectorAll('[data-mode]').forEach(button => button.addEventListener('click', () => {
      const state = stateOf(route);
      if (state.mode === button.dataset.mode) return;
      state.mode = button.dataset.mode;
      applySearchInputs(state);
      startSearch(false);
    }));
    byId('searchTopics').addEventListener('click', event => {
      const topic = event.target.closest('button');
      if (topic) editQuery(topic.textContent, false);
    });
    byId('searchMore').addEventListener('click', () => {
      const state = stateOf(route);
      if (!state.results || state.results.key !== resultKey(state)) return;
      byId('searchMore').disabled = true;
      runSearch(route, state, state.searchVersion, true);
    });

    const confirmation = byId('confirmDialog');
    byId('clearSaved').addEventListener('click', () => UI.openDialog(confirmation));
    byId('confirmClear').addEventListener('click', () => UI.closeDialog(confirmation, () => {
      saved.clear();
      const persisted = store(SAVED_KEY, []);
      refreshSaved();
      snack(persisted ? 'فُرّغت المحفوظات.' : 'فُرّغت المحفوظات لهذه الجلسة.');
    }));
    byId('savedMore').addEventListener('click', () => {
      const state = stateOf(route);
      state.savedLimit += PAGE_SIZE;
      presentSaved(route, state, false);
    });
    global.addEventListener('storage', event => {
      if (event.key === SAVED_KEY || event.key === null) { saved = loadSaved(); refreshSaved(); }
      if (event.key === SETTINGS_KEY || event.key === null) { settings = loadSettings(); applySettings(); }
    });

    byId('snackbarClose').addEventListener('click', hideSnack);
    byId('toTop').addEventListener('click', () => global.scrollTo({ top: 0, behavior: scrollBehavior() }));
    global.addEventListener('scroll', () => {
      updateScrollChrome();
      if (selectionText) scheduleSelection();
    }, { passive: true });
    global.visualViewport?.addEventListener('resize', () => { if (selectionText) scheduleSelection(); });
    document.addEventListener('selectionchange', scheduleSelection);
    selectionTools.addEventListener('pointerdown', event => event.preventDefault());
    byId('copySelection').addEventListener('click', async () => {
      if (!selectionText) return;
      const text = selectionText;
      try { await Copy.copyText(text); snack('نُسخ النص المحدد.'); }
      catch { snack('تعذر نسخ النص.'); }
      clearSelection();
    });
    byId('searchSelection').addEventListener('click', () => {
      if (!selectionText) return;
      const initialQuery = selectionText.replace(/\s+/g, ' ').slice(0, 160);
      const part = route.view === 'reader' ? stateOf(route).reader?.part ?? '' :
        route.view === 'search' ? stateOf(route).scope : '';
      navigate('search', { part, initialQuery, nested: true });
    });
  }

  function init() {
    applySettings();
    updateSavedBadge();
    wire();
    if ('scrollRestoration' in global.history) global.history.scrollRestoration = 'manual';
    const previous = global.history.state?.manhajRoute;
    if (previous && Object.prototype.hasOwnProperty.call(screen, previous.view) && typeof previous.key === 'string') {
      if (!previous.nested && previous.view !== 'reader') rootRoutes.set(previous.view, previous);
      writeRoute(previous, true, global.location.href);
      showRoute(previous);
    } else {
      const incoming = new URL(global.location.href);
      const id = incoming.searchParams.get('id');
      const home = rootRoute('library');
      writeRoute(home, true);
      showRoute(home);
      if (id && ids.test(id)) {
        const target = makeRoute('reader', { part: '', item: id });
        writeRoute(target, false, incoming);
        showRoute(target);
      }
    }

  }

  init();
})(window, document);
