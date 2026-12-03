'use strict';
const CATALOGUE = {
  LA: {
    label: 'Latin',
    authors: [
      { dir: 'Lucretius', name: 'Titus Lucretius Carus', short: 'Lucretius' }
    ]
  },
  DE: {
    label: 'German',
    authors: [
      { dir: 'Diels', name: 'Hermann Diels', short: 'Diels' }
    ]
  },
  EN: {
    label: 'English',
    authors: [
      { dir: 'Leonard', name: 'William Ellery Leonard', short: 'Leonard' },
      { dir: 'Munro',   name: 'H. A. J. Munro',        short: 'Munro' }
    ]
  },
  ES: {
    label: 'Spanish',
    authors: [
      { dir: 'Marchena', name: 'Marchena', short: 'Marchena' }
    ]
  },
  FR: {
    label: 'French',
    authors: [
      { dir: 'Chaniot', name: 'Chaniot', short: 'Chaniot' },
      { dir: 'Lefèvre', name: 'Lefèvre', short: 'Lefèvre' }
    ]
  },
  IT: {
    label: 'Italian',
    authors: [
      { dir: 'Marchetti', name: 'Marchetti', short: 'Marchetti' },
      { dir: 'Rapisardi', name: 'Rapisardi', short: 'Rapisardi' }
    ]
  }
};
const BOOK_NUMBERS   = [1, 2, 3, 4, 5, 6];
const ROMAN_NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI'];
const LANGUAGE_NAMES = {
  la: 'Latin',
  en: 'English',
  de: 'German',
  es: 'Spanish',
  fr: 'French',
  it: 'Italian'
};
const MAX_READERS      = 3;
const MIN_PANEL_WIDTH  = 280;   // must match the CSS min-width of .reader
const SEARCH_DELAY_MS  = 180;
const state = {
  readers: [],          // reader objects, in display order
  selectorMode: 'add',  // 'add' | 'replace'
  replaceTarget: null,
  nextReaderId: 1
};
const readingArea        = document.getElementById('reading-area');
const emptyState         = document.getElementById('empty-state');
const addButton          = document.getElementById('add-text-button');
const overlay            = document.getElementById('selector-overlay');
const selectorTitle      = document.getElementById('selector-title');
const languageSelect     = document.getElementById('select-language');
const authorSelect       = document.getElementById('select-author');
const bookSelect         = document.getElementById('select-book');
const selectorError      = document.getElementById('selector-error');
const selectorLoadButton = document.getElementById('selector-load');
const selectorCancel     = document.getElementById('selector-cancel');
const printRoot          = document.getElementById('print-root');
function initializeApp() {
  addButton.addEventListener('click', function () { openTextSelector('add', null); });
  selectorCancel.addEventListener('click', closeTextSelector);
  selectorLoadButton.addEventListener('click', handleSelectorLoad);
  languageSelect.addEventListener('change', populateAuthors);
  authorSelect.addEventListener('change', populateBooks);
  overlay.addEventListener('click', function (event) {
    if (event.target === overlay) closeTextSelector();
  });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && !overlay.hidden) closeTextSelector();
  });
  document.addEventListener('click', closeAllExportMenus);
  window.addEventListener('afterprint', function () {
    printRoot.replaceChildren();
  });
  updateAddButton();
}
function closeAllExportMenus(event) {
  document.querySelectorAll('.menu-list').forEach(function (list) {
    if (list.hidden) return;
    if (!list.parentElement.contains(event.target)) list.hidden = true;
  });
}
initializeApp();
function openTextSelector(mode, targetReader) {
  state.selectorMode   = mode;
  state.replaceTarget  = targetReader || null;
  selectorTitle.textContent = (mode === 'replace') ? 'REPLACE TEXT' : 'TEXTS';
  hideSelectorError();
  populateLanguages();
  overlay.hidden = false;
}
function closeTextSelector() {
  overlay.hidden = true;
  state.selectorMode  = 'add';
  state.replaceTarget = null;
}
function populateLanguages() {
  languageSelect.replaceChildren();
  Object.keys(CATALOGUE).forEach(function (code) {
    const option = document.createElement('option');
    option.value = code;
    option.textContent = code + ' \u2014 ' + CATALOGUE[code].label;
    languageSelect.appendChild(option);
  });
  populateAuthors();
}
function populateAuthors() {
  const languageCode = languageSelect.value;
  const authors = CATALOGUE[languageCode].authors;
  authorSelect.replaceChildren();
  authors.forEach(function (author, index) {
    const option = document.createElement('option');
    option.value = String(index);
    option.textContent = author.short;
    authorSelect.appendChild(option);
  });
  populateBooks();
}
function populateBooks() {
  bookSelect.replaceChildren();
  BOOK_NUMBERS.forEach(function (number) {
    const option = document.createElement('option');
    option.value = String(number);
    option.textContent = 'Book ' + ROMAN_NUMERALS[number - 1];
    bookSelect.appendChild(option);
  });
}
function showSelectorError(message) {
  selectorError.textContent = message;
  selectorError.hidden = false;
}
function hideSelectorError() {
  selectorError.textContent = '';
  selectorError.hidden = true;
}
async function handleSelectorLoad() {
  const languageCode = languageSelect.value;
  const authorIndex  = Number(authorSelect.value);
  const bookNumber   = Number(bookSelect.value);
  const author       = CATALOGUE[languageCode].authors[authorIndex];
  const filePath = buildTextPath(languageCode, author.dir, bookNumber);
  const isDuplicate = state.readers.some(function (reader) {
    return reader.filePath === filePath && reader !== state.replaceTarget;
  });
  if (isDuplicate) {
    showSelectorError('That text is already open in another panel. Choose a different book or edition.');
    return;
  }
  if (state.selectorMode === 'add' && state.readers.length >= MAX_READERS) {
    showSelectorError('All three reading positions are occupied. Remove a text before adding another.');
    return;
  }
  selectorLoadButton.disabled = true;
  selectorLoadButton.textContent = 'LOADING\u2026';
  try {
    const rawXML  = await loadXML(filePath);
    const xmlDoc  = parseXML(rawXML);
    const meta    = extractMetadata(xmlDoc, { languageCode, author, bookNumber });
    const content = extractContentText(xmlDoc);
    const selection = { languageCode: languageCode, author: author, bookNumber: bookNumber };
    if (state.selectorMode === 'add') {
      addReader(meta, rawXML, content, filePath, selection);
    } else {
      replaceReader(state.replaceTarget, meta, rawXML, content, filePath, selection);
    }
    closeTextSelector();
  } catch (error) {
    showSelectorError(error.message);
  } finally {
    selectorLoadButton.disabled = false;
    selectorLoadButton.textContent = 'LOAD';
  }
}
function buildTextPath(languageCode, authorDirectory, bookNumber) {
  const bookPart = String(bookNumber).padStart(2, '0');
  return 'TEXTS/' + languageCode + '/' + authorDirectory + '/book-' + bookPart + '.xml';
}
async function loadXML(path) {
  let response;
  try {
    response = await fetch(path);
  } catch (networkError) {
    throw new Error('Could not reach "' + path + '". Is the local server running and is the file in place?');
  }
  if (!response.ok) {
    throw new Error('Could not load "' + path + '" (HTTP ' + response.status + ').');
  }
  const text = await response.text();
  if (!text.trim()) {
    throw new Error('The file "' + path + '" is empty.');
  }
  return text;
}
function parseXML(rawXML) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(rawXML, 'application/xml');
  const parseError = doc.querySelector('parsererror');
  if (parseError) {
    const detail = (parseError.textContent || '').trim().split('\n')[0];
    throw new Error('The XML file is malformed. ' + detail);
  }
  return doc;
}
function extractMetadata(xmlDoc, selection) {
  const root = xmlDoc.documentElement;
  const get = function (name) { return (root.getAttribute(name) || '').trim(); };
  const xmlLanguage  = get('language').toLowerCase();
  const languageCode = xmlLanguage || selection.languageCode.toLowerCase();
  const bookNumber   = Number(get('book')) || selection.bookNumber;
  const translator   = get('translator');
  const authorName   = get('author');
  return {
    id:            get('id'),
    work:          get('work') || 'De rerum natura',
    author:        authorName || 'Titus Lucretius Carus',
    languageCode:  languageCode,
    languageName:  LANGUAGE_NAMES[languageCode] || CATALOGUE[selection.languageCode].label,
    type:          get('type'),
    translator:    translator,
    book:          String(bookNumber),
    bookRoman:     ROMAN_NUMERALS[bookNumber - 1] || String(bookNumber),
    displayAuthor: translator || authorName || selection.author.name,
    displayBook:   'Book ' + (ROMAN_NUMERALS[bookNumber - 1] || String(bookNumber))
  };
}
function extractContentText(xmlDoc) {
  const contentElement = xmlDoc.getElementsByTagName('content')[0];
  if (!contentElement) {
    throw new Error('The selected XML file contains no <content> element.');
  }
  let text = readNodeText(contentElement);
  text = dedent(text);
  return text.trim();
}
function readNodeText(node) {
  let result = '';
  node.childNodes.forEach(function (child) {
    if (child.nodeType === Node.TEXT_NODE) {
      result += child.nodeValue;
      return;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) return;
    const tag = child.tagName.toLowerCase();
    if (tag === 'br') { result += '\n'; return; }
    const isBlock = ['p', 'div', 'l', 'line', 'lb', 'seg', 'section', 'stanza'].includes(tag);
    if (isBlock) result += '\n';
    result += readNodeText(child);
    if (isBlock) result += '\n';
  });
  return result;
}
function dedent(text) {
  const lines = text.split('\n');
  let smallestIndent = Infinity;
  lines.forEach(function (line) {
    if (line.trim() === '') return;
    const indent = line.match(/^[ \t]*/)[0].length;
    if (indent < smallestIndent) smallestIndent = indent;
  });
  if (!isFinite(smallestIndent) || smallestIndent === 0) return text;
  return lines.map(function (line) {
    return (line.trim() === '') ? '' : line.slice(smallestIndent);
  }).join('\n');
}
function addReader(meta, rawXML, contentText, filePath, selection) {
  const reader = createReaderObject(meta, rawXML, contentText, filePath, selection);
  if (state.readers.length === 0) {
    reader.grow = 1;
  } else {
    const total = state.readers.reduce(function (sum, r) { return sum + r.grow; }, 0);
    reader.grow = total / state.readers.length;
  }
  state.readers.push(reader);
  readingArea.appendChild(reader.element);
  reader.element.style.flexGrow = String(reader.grow);
  renderReaderContent(reader);
  refreshLayout();
}
function replaceReader(reader, meta, rawXML, contentText, filePath, selection) {
  if (!reader) return;
  reader.meta        = meta;
  reader.rawXML      = rawXML;
  reader.contentText = contentText;
  reader.filePath    = filePath;
  reader.selection   = selection;
  reader.matches     = [];
  reader.matchIndex  = -1;
  reader.searchQuery = '';
  reader.ui.searchInput.value = '';
  reader.ui.countSpan.textContent = '0/0';
  renderReaderContent(reader);
}
function removeReader(reader) {
  const index = state.readers.indexOf(reader);
  if (index === -1) return;
  state.readers.splice(index, 1);
  reader.element.remove();
  refreshLayout();
}
function createReaderObject(meta, rawXML, contentText, filePath, selection) {
  const element = document.createElement('section');
  element.className = 'reader';
  element.dataset.readerId = String(state.nextReaderId++);
  const reader = {
    id: element.dataset.readerId,
    element: element,
    meta: meta,
    rawXML: rawXML,
    contentText: contentText,
    filePath: filePath,
    selection: selection,
    grow: 1,
    matches: [],
    matchIndex: -1,
    searchQuery: '',
    ui: null
  };
  element.readerData = reader;
  buildReaderInterface(reader);
  return reader;
}
function makeToolButton(label, title) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'tool-button';
  button.textContent = label;
  if (title) button.title = title;
  return button;
}
function buildReaderInterface(reader) {
  const header = document.createElement('header');
  header.className = 'reader-header';
  const metaRow = document.createElement('div');
  metaRow.className = 'reader-meta';
  const authorSpan = document.createElement('span');
  authorSpan.className = 'reader-author';
  const languageSpan = document.createElement('span');
  languageSpan.className = 'reader-lang';
  const bookSpan = document.createElement('span');
  bookSpan.className = 'reader-book';
  metaRow.append(authorSpan, languageSpan, bookSpan);
  const tools = document.createElement('div');
  tools.className = 'reader-tools';
  const searchInput = document.createElement('input');
  searchInput.type = 'search';
  searchInput.className = 'search-input';
  searchInput.placeholder = 'Search in this text';
  searchInput.setAttribute('aria-label', 'Search in this text');
  const countSpan = document.createElement('span');
  countSpan.className = 'search-count';
  countSpan.textContent = '0/0';
  const previousButton = makeToolButton('\u2191', 'Previous match');
  const nextButton     = makeToolButton('\u2193', 'Next match');
  const exportWrapper = document.createElement('div');
  exportWrapper.className = 'menu';
  const exportButton = makeToolButton('EXPORT', 'Export this book');
  const exportList = document.createElement('ul');
  exportList.className = 'menu-list';
  exportList.hidden = true;
  ['TXT', 'XML', 'MD', 'PDF', 'JSON'].forEach(function (format) {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = format;
    button.addEventListener('click', function () {
      exportList.hidden = true;
      exportReader(reader, format);
    });
    item.appendChild(button);
    exportList.appendChild(item);
  });
  exportButton.addEventListener('click', function (event) {
    event.stopPropagation();
    const willOpen = exportList.hidden;
    document.querySelectorAll('.menu-list').forEach(function (list) { list.hidden = true; });
    exportList.hidden = !willOpen;
  });
  exportWrapper.append(exportButton, exportList);
  const replaceButton = makeToolButton('REPLACE', 'Replace this text');
  replaceButton.addEventListener('click', function () {
    openTextSelector('replace', reader);
  });
  const removeButton = makeToolButton('REMOVE', 'Remove this text');
  removeButton.addEventListener('click', function () {
    removeReader(reader);
  });
  tools.append(searchInput, countSpan, previousButton, nextButton,
               exportWrapper, replaceButton, removeButton);
  const contentElement = document.createElement('div');
  contentElement.className = 'reader-content';
  header.append(metaRow, tools);
  reader.element.append(header, contentElement);
  reader.ui = {
    authorSpan: authorSpan,
    languageSpan: languageSpan,
    bookSpan: bookSpan,
    searchInput: searchInput,
    countSpan: countSpan,
    previousButton: previousButton,
    nextButton: nextButton,
    contentElement: contentElement
  };
  let searchTimer = null;
  searchInput.addEventListener('input', function () {
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(function () {
      searchWithinPanel(reader, searchInput.value);
    }, SEARCH_DELAY_MS);
  });
  searchInput.addEventListener('keydown', function (event) {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    navigateMatches(reader, event.shiftKey ? -1 : 1);
  });
  previousButton.addEventListener('click', function () { navigateMatches(reader, -1); });
  nextButton.addEventListener('click', function () { navigateMatches(reader, 1); });
}
function isLatinReader(reader) {
  const code = (reader.meta.languageCode || '').toLowerCase();
  if (code) return code === 'la';
  return reader.selection.languageCode === 'LA';
}
function renderReaderContent(reader) {
  const ui = reader.ui;
  ui.authorSpan.textContent   = reader.meta.displayAuthor;
  ui.languageSpan.textContent = reader.meta.languageName;
  ui.bookSpan.textContent     = reader.meta.displayBook;
  ui.contentElement.replaceChildren();
  if (isLatinReader(reader)) {
    ui.contentElement.appendChild(createLatinFragment(reader.contentText));
  } else {
    ui.contentElement.appendChild(document.createTextNode(reader.contentText));
  }
}
function createLatinFragment(text) {
  const fragment = document.createDocumentFragment();
  const wordPattern = /\p{L}[\p{L}\p{M}\u2019']*/gu;
  let lastIndex = 0;
  let match;
  while ((match = wordPattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      fragment.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
    }
    const word = match[0];
    const link = document.createElement('a');
    link.href = 'https://logeion.uchicago.edu/morpho/' + encodeURIComponent(word);
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.className = 'latin-word';
    link.textContent = word;
    fragment.appendChild(link);
    lastIndex = match.index + word.length;
  }
  if (lastIndex < text.length) {
    fragment.appendChild(document.createTextNode(text.slice(lastIndex)));
  }
  return fragment;
}
function updateAddButton() {
  const isFull = state.readers.length >= MAX_READERS;
  addButton.disabled = isFull;
  addButton.title = isFull ? 'All three reading positions are occupied.' : 'Add a text';
}
function refreshLayout() {
  readingArea.querySelectorAll('.divider').forEach(function (divider) {
    divider.remove();
  });
  const panels = state.readers.map(function (reader) { return reader.element; });
  for (let i = 0; i < panels.length - 1; i++) {
    const divider = document.createElement('div');
    divider.className = 'divider';
    divider.setAttribute('role', 'separator');
    divider.setAttribute('aria-orientation', 'vertical');
    divider.addEventListener('mousedown', function (event) {
      beginResize(event, divider);
    });
    readingArea.insertBefore(divider, panels[i + 1]);
  }
  emptyState.hidden = state.readers.length > 0;
  updateAddButton();
}
function readGrow(element) {
  const value = parseFloat(element.style.flexGrow);
  return (Number.isFinite(value) && value > 0) ? value : 1;
}
function writeGrow(reader, value) {
  reader.grow = Math.max(0.05, value);
  reader.element.style.flexGrow = String(reader.grow);
}
function beginResize(event, divider) {
  event.preventDefault();
  const leftElement  = divider.previousElementSibling;
  const rightElement = divider.nextElementSibling;
  if (!leftElement || !rightElement) return;
  const leftIndex = state.readers.findIndex(function (r) { return r.element === leftElement; });
  if (leftIndex < 0 || leftIndex + 1 >= state.readers.length) return;
  const leftReader  = state.readers[leftIndex];
  const rightReader = state.readers[leftIndex + 1];
  const startX     = event.clientX;
  const leftWidth  = leftElement.getBoundingClientRect().width;
  const rightWidth = rightElement.getBoundingClientRect().width;
  const pairWidth  = leftWidth + rightWidth;
  if (pairWidth < MIN_PANEL_WIDTH * 2) return;
  const totalGrow = readGrow(leftElement) + readGrow(rightElement);
  function onMouseMove(moveEvent) {
    let newLeftWidth = leftWidth + (moveEvent.clientX - startX);
    if (newLeftWidth < MIN_PANEL_WIDTH) newLeftWidth = MIN_PANEL_WIDTH;
    if (newLeftWidth > pairWidth - MIN_PANEL_WIDTH) newLeftWidth = pairWidth - MIN_PANEL_WIDTH;
    const ratio = newLeftWidth / pairWidth;
    writeGrow(leftReader, totalGrow * ratio);
    writeGrow(rightReader, totalGrow * (1 - ratio));
  }
  function onMouseUp() {
    document.removeEventListener('mousemove', onMouseMove);
    document.removeEventListener('mouseup', onMouseUp);
    document.body.classList.remove('is-resizing');
  }
  document.addEventListener('mousemove', onMouseMove);
  document.addEventListener('mouseup', onMouseUp);
  document.body.classList.add('is-resizing');
}
function searchWithinPanel(reader, query) {
  const contentElement = reader.ui.contentElement;
  clearHighlights(contentElement);
  reader.matches     = [];
  reader.matchIndex  = -1;
  reader.searchQuery = query;
  if (!query || query.trim() === '') {
    updateMatchCounter(reader);
    return;
  }
  const found = findMatches(contentElement, query);
  if (found.ranges.length === 0) {
    updateMatchCounter(reader);
    return;
  }
  reader.matches    = found.ranges;
  reader.matchIndex = 0;
  applyHighlightMarks(found.nodeInfo, found.ranges);
  updateMatchCounter(reader);
  updateCurrentMatch(reader);
}
function collectTextNodes(container) {
  const nodes = [];
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, null);
  let node;
  while ((node = walker.nextNode())) {
    if (node.nodeValue.length > 0) nodes.push(node);
  }
  return nodes;
}
function findMatches(container, query) {
  const textNodes = collectTextNodes(container);
  let fullText = '';
  const nodeInfo = [];
  textNodes.forEach(function (node) {
    nodeInfo.push({
      node: node,
      start: fullText.length,
      end: fullText.length + node.nodeValue.length
    });
    fullText += node.nodeValue;
  });
  const haystack = fullText.toLowerCase();
  const needle   = query.toLowerCase();
  const ranges = [];
  let from = 0;
  while (true) {
    const position = haystack.indexOf(needle, from);
    if (position === -1) break;
    ranges.push({ start: position, end: position + needle.length });
    from = position + needle.length;
  }
  return { nodeInfo: nodeInfo, ranges: ranges };
}
function applyHighlightMarks(nodeInfo, ranges) {
  let rangePointer = 0;
  nodeInfo.forEach(function (info) {
    while (rangePointer < ranges.length && ranges[rangePointer].end <= info.start) {
      rangePointer++;
    }
    const overlaps = [];
    let i = rangePointer;
    while (i < ranges.length && ranges[i].start < info.end) {
      const overlapStart = Math.max(ranges[i].start, info.start);
      const overlapEnd   = Math.min(ranges[i].end, info.end);
      if (overlapStart < overlapEnd) {
        overlaps.push({
          index: i,
          start: overlapStart - info.start,
          end: overlapEnd - info.start
        });
      }
      i++;
    }
    if (overlaps.length === 0) return;
    const originalText = info.node.nodeValue;
    const fragment = document.createDocumentFragment();
    let cursor = 0;
    overlaps.forEach(function (overlap) {
      if (overlap.start > cursor) {
        fragment.appendChild(document.createTextNode(originalText.slice(cursor, overlap.start)));
      }
      const mark = document.createElement('mark');
      mark.className = 'search-hit';
      mark.dataset.matchIndex = String(overlap.index);
      mark.textContent = originalText.slice(overlap.start, overlap.end);
      fragment.appendChild(mark);
      cursor = overlap.end;
    });
    if (cursor < originalText.length) {
      fragment.appendChild(document.createTextNode(originalText.slice(cursor)));
    }
    if (info.node.parentNode) {
      info.node.parentNode.replaceChild(fragment, info.node);
    }
  });
}
function clearHighlights(container) {
  const marks = container.querySelectorAll('mark.search-hit');
  marks.forEach(function (mark) {
    const parent = mark.parentNode;
    if (!parent) return;
    while (mark.firstChild) {
      parent.insertBefore(mark.firstChild, mark);
    }
    parent.removeChild(mark);
  });
  if (marks.length > 0) container.normalize();
}
function updateMatchCounter(reader) {
  const total   = reader.matches.length;
  const current = (total > 0 && reader.matchIndex >= 0) ? reader.matchIndex + 1 : 0;
  reader.ui.countSpan.textContent = current + '/' + total;
}
function navigateMatches(reader, direction) {
  if (reader.matches.length === 0) return;
  const total = reader.matches.length;
  reader.matchIndex = (reader.matchIndex + direction + total) % total;
  updateMatchCounter(reader);
  updateCurrentMatch(reader);
}
function updateCurrentMatch(reader) {
  const contentElement = reader.ui.contentElement;
  contentElement.querySelectorAll('mark.search-hit.is-current').forEach(function (mark) {
    mark.classList.remove('is-current');
  });
  if (reader.matchIndex < 0) return;
  const marks = contentElement.querySelectorAll(
    'mark.search-hit[data-match-index="' + reader.matchIndex + '"]'
  );
  if (marks.length === 0) return;
  marks.forEach(function (mark) { mark.classList.add('is-current'); });
  scrollElementIntoView(contentElement, marks[0]);
}
function scrollElementIntoView(container, element) {
  const containerRect = container.getBoundingClientRect();
  const elementRect   = element.getBoundingClientRect();
  const offsetTop = elementRect.top - containerRect.top;
  if (offsetTop < 0 || offsetTop + elementRect.height > containerRect.height) {
    container.scrollTop += offsetTop - (containerRect.height / 2) + (elementRect.height / 2);
  }
}
function exportReader(reader, format) {
  try {
    if (format === 'TXT')  exportTXT(reader);
    if (format === 'XML')  exportXML(reader);
    if (format === 'MD')   exportMarkdown(reader);
    if (format === 'PDF')  exportPDF(reader);
    if (format === 'JSON') exportJSON(reader);
  } catch (error) {
    window.alert('Export failed: ' + error.message);
  }
}
function slugify(value) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
function buildFileBaseName(reader) {
  const languageCode = (reader.selection.languageCode || 'xx').toLowerCase();
  const authorSlug   = slugify(reader.selection.author.dir);
  const bookPart     = String(reader.selection.bookNumber).padStart(2, '0');
  return 'lucretius-' + languageCode + '-' + authorSlug + '-book-' + bookPart;
}
function downloadFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url  = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
}
function exportTXT(reader) {
  const meta  = reader.meta;
  const lines = [];
  lines.push(meta.work);
  lines.push('');
  lines.push('Author: ' + meta.author);
  if (meta.translator) lines.push('Translator: ' + meta.translator);
  lines.push('Language: ' + meta.languageName);
  lines.push('Book: ' + meta.bookRoman);
  lines.push('');
  lines.push('---');
  lines.push('');
  lines.push(reader.contentText);
  lines.push('');
  downloadFile(buildFileBaseName(reader) + '.txt', lines.join('\n'), 'text/plain;charset=utf-8');
}
function exportXML(reader) {
  downloadFile(buildFileBaseName(reader) + '.xml', reader.rawXML, 'application/xml;charset=utf-8');
}
function exportMarkdown(reader) {
  const meta  = reader.meta;
  const lines = [];
  lines.push('# ' + meta.work);
  lines.push('');
  lines.push('**Author:** ' + meta.author);
  if (meta.translator) lines.push('**Translator:** ' + meta.translator);
  lines.push('**Language:** ' + meta.languageName);
  lines.push('**Book:** ' + meta.bookRoman);
  lines.push('');
  lines.push('---');
  lines.push('');
  lines.push(reader.contentText);
  lines.push('');
  downloadFile(buildFileBaseName(reader) + '.md', lines.join('\n'), 'text/markdown;charset=utf-8');
}
function exportJSON(reader) {
  const meta = reader.meta;
  const data = {
    id:       meta.id,
    work:     meta.work,
    author:   meta.author,
    language: meta.languageCode,
    type:     meta.type,
    book:     meta.book,
    content:  reader.contentText
  };
  if (meta.translator) data.translator = meta.translator;
  downloadFile(
    buildFileBaseName(reader) + '.json',
    JSON.stringify(data, null, 4),
    'application/json;charset=utf-8'
  );
}
function exportPDF(reader) {
  const meta = reader.meta;
  printRoot.replaceChildren();
  const header = document.createElement('div');
  header.className = 'print-meta';
  const title = document.createElement('h1');
  title.textContent = meta.work;
  const subtitle = document.createElement('p');
  subtitle.textContent = meta.displayAuthor + ' \u00B7 ' + meta.languageName + ' \u00B7 ' + meta.displayBook;
  const rule = document.createElement('hr');
  header.append(title, subtitle, rule);
  const content = document.createElement('div');
  content.className = 'print-content';
  content.textContent = reader.contentText;
  printRoot.append(header, content);
  window.print();
}
