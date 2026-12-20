(function (global) {
  'use strict';

  const requests = new Map();
  const books = new Map();
  const indexes = new Map();
  const arabicDigits = '٠١٢٣٤٥٦٧٨٩';
  const persianDigits = '۰۱۲۳۴۵۶۷۸۹';

  function cached(map, key, load) {
    if (!map.has(key)) {
      map.set(key, load().catch(error => {
        map.delete(key);
        throw error;
      }));
    }
    return map.get(key);
  }

  function json(path) {
    return cached(requests, path, async () => {
      const response = await fetch(path);
      if (!response.ok) throw new Error('تعذر تحميل ' + path);
      const value = await response.json();
      if (!Array.isArray(value)) throw new Error('صيغة بيانات غير صالحة في ' + path);
      return value;
    });
  }

  function digits(value) {
    return String(value ?? '').replace(/[٠-٩۰-۹]/g, digit => {
      const index = arabicDigits.indexOf(digit);
      return index < 0 ? persianDigits.indexOf(digit) : index;
    });
  }

  function arabicNumber(value) {
    return String(value ?? '').replace(/[0-9]/g, digit => arabicDigits[Number(digit)]);
  }

  function normalize(value) {
    return digits(value).normalize('NFKC').toLowerCase()
      .replace(/[\u0610-\u061a\u0640\u064b-\u065f\u0670\u06d6-\u06ed\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '')
      .replace(/[إأآٱ]/g, 'ا')
      .replace(/ة/g, 'ه')
      .replace(/[ىئ]/g, 'ي')
      .replace(/ؤ/g, 'و')
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim();
  }

  const entities = new Map([
    ['nbsp', ' '], ['amp', '&'], ['lt', '<'], ['gt', '>'], ['quot', '"'],
    ['apos', "'"], ['ndash', '–'], ['mdash', '—'], ['hellip', '…'],
    ['laquo', '«'], ['raquo', '»'], ['lsquo', '‘'], ['rsquo', '’'],
    ['ldquo', '“'], ['rdquo', '”'], ['zwnj', ''], ['zwj', '']
  ]);

  function plainText(value) {
    return String(value ?? '').replace(/<br\s*\/?>|<\/(?:p|h[1-6]|div|li)>/gi, '\n')
      .replace(/<\/?[a-z][^<>]*>/gi, '')
      .replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (entity, name) => {
        if (name[0] !== '#') return entities.get(name.toLowerCase()) ?? entity;
        const hexadecimal = name[1].toLowerCase() === 'x';
        const code = parseInt(name.slice(hexadecimal ? 2 : 1), hexadecimal ? 16 : 10);
        return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : entity;
      }).replace(/\ufeff/g, '').trim();
  }

  function partId(value) {
    const id = digits(value);
    return /^[1-9]\d*$/.test(id) ? id : '';
  }

  function itemId(question, filePart) {
    const part = partId(filePart) || partId(question.part);
    return String(question.id ?? ('p' + (part || 0) + '-o' + (question.order ?? 0)));
  }

  function issueNumber(question) {
    return question.order ?? '';
  }

  function displayOrder(question) {
    return issueNumber(question);
  }

  function pairs(question) {
    if (!Array.isArray(question.qa)) return [];
    return question.qa.map(row => {
      const pair = row ?? {};
      return {
        q: String(pair.q ?? pair.question ?? ''),
        a: String(pair.a ?? pair.answer ?? '')
      };
    });
  }

  const HEADING_TITLE_FIXES = new Map([['كتاب الح', 'كتاب الحج']]);

  function displayHeadingTitle(rawTitle) {
    const title = String(rawTitle ?? '').replace(/\s+/g, ' ').trim();
    return HEADING_TITLE_FIXES.get(title) ?? title;
  }

  function headingRangeSuffix(firstOrder, lastOrder) {
    const first = String(firstOrder ?? '');
    if (!first) return '';
    const last = String(lastOrder ?? '');
    if (last && last !== first) {
      return ' (مسائل ' + arabicNumber(first) + '–' + arabicNumber(last) + ')';
    }
    return ' (مسألة ' + arabicNumber(first) + ')';
  }

  const VERBATIM_MARKS =
    /[\u0610-\u061a\u0640\u064b-\u065f\u0670\u06d6-\u06ed\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;

  function verbatimTextKey(value) {
    return String(value ?? '')
      .replace(VERBATIM_MARKS, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function verbatimIssueKey(item) {
    const keyed = pairs(item).map(pair => ({
      q: verbatimTextKey(pair.q),
      a: verbatimTextKey(pair.a)
    }));
    if (!keyed.length || !keyed.some(pair => pair.q)) return null;
    return JSON.stringify(keyed);
  }

  let duplicatesRequest;
  function verbatimDuplicates() {
    if (!duplicatesRequest) {
      duplicatesRequest = (async () => {
        const volumes = await collection('');
        const byKey = new Map();
        for (const volume of volumes) {
          for (const entry of volume.qEntries) {
            const key = verbatimIssueKey(entry.item);
            if (!key) continue;
            const list = byKey.get(key) ?? [];
            list.push(entry);
            byKey.set(key, list);
          }
        }
        const byId = new Map();
        for (const entries of byKey.values()) {
          if (entries.length < 2) continue;
          const group = { entries };
          for (const entry of entries) byId.set(itemId(entry.item, entry.part), group);
        }
        return byId;
      })().catch(error => {
        duplicatesRequest = undefined;
        throw error;
      });
    }
    return duplicatesRequest;
  }

  let catalogRequest;
  function catalog() {
    if (!catalogRequest) {
      catalogRequest = json('Namebooks.json').then(items => {
        const visible = items.filter(book => book.visible !== false && partId(book.id))
          .map(book => ({ id: partId(book.id), name: String(book.name || book.id) }));
        if (!visible.length) throw new Error('لا توجد كتب في المكتبة.');
        return visible;
      }).catch(error => {
        catalogRequest = null;
        throw error;
      });
    }
    return catalogRequest;
  }

  function anchor(item) {
    const order = Number(item.anchorOrder);
    if (order >= 1) return order;
    return (Date.parse(item.createdAt) || 0) / 1e15;
  }

  function makeBook(id, questions, allHeadings, allPassages) {
    const headings = allHeadings.filter(item => partId(item.part) === id)
      .sort((a, b) => anchor(a) - anchor(b));
    const passages = allPassages.filter(item => partId(item.part) === id)
      .sort((a, b) => anchor(a) - anchor(b));
    const headingGroups = new Map(headings.map(heading => [String(heading.id), []]));
    const qEntries = questions.map(item => ({ type: 'q', part: id, item, position: Number(item.order) || 0 }))
      .sort((a, b) => a.position - b.position);
    const tEntries = passages.map(item => ({ type: 't', part: id, item, position: anchor(item) - 0.05 }));
    const hEntries = headings.map(item => ({ type: 'h', part: id, item, position: anchor(item) - 0.1 }));
    const entries = [...hEntries, ...tEntries, ...qEntries].sort((a, b) => a.position - b.position);
    let currentHeading = null;
    for (const entry of entries) {
      if (entry.type === 'h') {
        currentHeading = String(entry.item.id);
      } else {
        const headingId = entry.type === 'q' ? String(entry.item.headerId || '') : currentHeading;
        headingGroups.get(headingId)?.push(entry);
      }
    }
    return { id, entries, qEntries, tEntries, hEntries, headingGroups };
  }

  function book(id) {
    const part = partId(id);
    if (!part) return Promise.reject(new Error('رقم الكتاب غير صالح.'));
    return cached(books, part, async () => {
      const [questions, headings, passages] = await Promise.all([
        json('Books/part' + part + '.json'), json('headers.json'), json('texts.json')
      ]);
      return makeBook(part, questions, headings, passages);
    });
  }

  async function collection(part) {
    if (part) return [await book(part)];
    const entries = await catalog();
    return Promise.all(entries.map(item => book(item.id)));
  }

  function searchIndex(volume) {
    if (!indexes.has(volume.id)) {
      const entries = [...volume.qEntries, ...volume.tEntries];
      const rows = entries.map(entry => {
        const item = entry.item;
        const body = entry.type === 'q'
          ? pairs(item).flatMap(pair => [pair.q, pair.a])
          : [item.content];
        const text = normalize(plainText([...body, item.footnotes].filter(Boolean).join('\n')));
        return { entry, text };
      });
      indexes.set(volume.id, rows);
    }
    return indexes.get(volume.id);
  }

  let lastMatch;
  async function search({ query, mode, part, offset = 0, limit = 24 }) {
    const normalized = mode === 'number' ? digits(query).replace(/\D/g, '') : normalize(query);
    if (!normalized) return { entries: [], total: 0, fallback: false };
    const key = JSON.stringify([mode, part, normalized]);
    let match = lastMatch?.key === key ? lastMatch : null;
    if (!match) {
      const volumes = await collection(part);
      let entries;
      let fallback = false;
      if (mode === 'number') {
        const number = Number(normalized);
        entries = volumes.flatMap(volume => volume.qEntries)
          .filter(entry => Number(entry.item.order) === number);
      } else {
        const terms = [...new Set(normalized.split(' '))];
        entries = volumes.flatMap(volume => searchIndex(volume)
          .filter(row => terms.every(term => row.text.includes(term)))
          .map(row => row.entry));
      }
      match = { key, entries, fallback };
      lastMatch = match;
    }
    return { entries: match.entries.slice(offset, offset + limit), total: match.entries.length, fallback: match.fallback };
  }

  global.ManhajLibrary = {
    arabicNumber, book, catalog, collection, digits, displayHeadingTitle,
    displayOrder, headingRangeSuffix, issueNumber, itemId,
    normalize, pairs, partId, plainText, search,
    verbatimDuplicates, verbatimIssueKey, verbatimTextKey
  };
})(globalThis);
