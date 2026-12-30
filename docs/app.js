(() => {
  'use strict';

  const api = window.ColumnTrail;
  const byId = id => document.getElementById(id);
  const example = {
    reference: 'member_id,team,role\n001,Robotics,Lead\n002,Design,Member\n003,"Music, Arts",Member',
    candidate: 'team;member_id;status\nRobotics;001;Active\nDesign;002\nMusic;003;Active',
    fixed: 'member_id,team,role\n004,Robotics,Member\n005,"Music, Arts",Lead'
  };
  const messages = {
    local: ['Processed on this device', 'Обработка на этом устройстве'],
    title: ['What changed in your CSV?', 'Что изменилось в CSV?'],
    sub: ['Compare headers, column order, separators and row widths.',
      'Сравните заголовки, порядок столбцов, разделители и число полей в строках.'],
    demo: ['Load example', 'Загрузить пример'],
    clear: ['Clear both', 'Очистить всё'],
    reference: ['Reference', 'Образец'],
    candidate: ['New export', 'Новый файл'],
    openRef: ['Open CSV or JSON', 'Открыть CSV или JSON'],
    open: ['Open CSV', 'Открыть CSV'],
    sep: ['Separator', 'Разделитель'],
    save: ['Save reference headers (.json)', 'Сохранить заголовки образца (.json)'],
    tip: ['Check header names before sharing.', 'Проверьте названия перед публикацией.'],
    compare: ['Compare files', 'Сравнить файлы'],
    repairNote: ['Test the same reference against a corrected example.', 'Сравните тот же образец с исправленной выгрузкой.'],
    fix: ['Try corrected CSV', 'Проверить исправленный CSV'],
    limit: ['UTF-8 · 8 MiB per file · 512 columns · Header required', 'UTF-8 · До 8 МиБ на файл · До 512 столбцов · Нужны заголовки'],
    scope: ['Checks structure only. The header is record 1. Empty lines are skipped.',
      'Проверяется только структура. Заголовок — запись №1. Пустые строки пропускаются.'],
    paste: ['Paste or drop a CSV here', 'Вставьте текст или перетащите CSV'],
    sample: ['Example', 'Пример'],
    typed: ['Edited text', 'Текст'],
    empty: ['No file selected', 'Файл не выбран'],
    auto: ['Auto', 'Авто'],
    comma: ['Comma', 'Запятая'],
    semicolon: ['Semicolon', 'Точка с запятой'],
    tab: ['Tab', 'Табуляция'],
    pipe: ['Pipe', 'Черта |'],
    delimiter: ['Separator', 'Разделитель'],
    missing: ['Missing columns', 'Пропали столбцы'],
    added: ['New columns', 'Новые столбцы'],
    order: ['Shared column order', 'Порядок общих столбцов'],
    width: ['Wrong field count', 'Неверное число полей'],
    total: ['Affected rows', 'Строк с ошибками'],
    record: ['Record', 'Запись'],
    expected: ['expected', 'ожидалось'],
    rows: ['Data rows', 'Строк данных'],
    columns: ['Columns', 'Столбцов'],
    success: ['Structure matches', 'Структура совпадает'],
    differences: ['Differences found', 'Найдены расхождения'],
    error: ['Check the input', 'Проверьте данные'],
    saved: ['Download prepared. The contract contains the separator and header names.',
      'Файл подготовлен. В нём сохранены разделитель и названия столбцов.'],
    fileError: ['Cannot read the file. Use one UTF-8 file up to 8 MiB.',
      'Не удалось прочитать файл. Выберите один файл UTF-8 до 8 МиБ.'],
    required: ['Add a CSV with a header.', 'Добавьте CSV с заголовками.'],
    ambiguous: ['Ambiguous header. Select a separator explicitly.', 'Не удалось определить разделитель. Выберите его вручную.']
  };
  let lang = navigator.language.toLowerCase().startsWith('ru') ? 1 : 0;
  const t = key => messages[key][lang];
  const separators = new Map([['', 'auto'], [',', 'comma'], [';', 'semicolon'], ['\t', 'tab'], ['|', 'pipe']]);
  const sides = ['reference', 'candidate'];
  const sources = { reference: {}, candidate: {} };
  const revisions = { reference: 0, candidate: 0 };
  let showDemoFix = false;

  // Keep command-line diagnostics in English while translating the same errors in the page.
  function errorText(error) {
    if (!lang || !(error instanceof api.InputError)) return error.message;
    const translations = [
      [/^Cannot decode/, 'Не удалось прочитать файл. Сохраните его в UTF-8.'],
      [/^NUL character/, 'Найден нулевой символ. Сохраните файл в UTF-8.'],
      [/^File exceeds/, 'Размер файла превышает 8 МиБ.'],
      [/^Ambiguous/, t('ambiguous')],
      [/^Choose comma/, 'Выберите запятую, точку с запятой, табуляцию или вертикальную черту.'],
      [/^No header/, t('required')],
      [/^Invalid contract/, 'Ошибка JSON. Выберите файл заголовков, сохранённый в ColumnTrail.'],
      [/^Expected a ColumnTrail/, 'Нужен файл заголовков ColumnTrail версии 1.'],
      [/^Expected 1 to 512/, 'Допустимо от 1 до 512 столбцов.'],
      [/^Invalid or empty header in column (\d+)\./, 'Пустой или некорректный заголовок в столбце $1.'],
      [/^Duplicate header in column (\d+)\./, 'Заголовок в столбце $1 повторяется.'],
      [/^Header (\d+) exceeds 256 characters\./, 'Заголовок $1 длиннее 256 символов.'],
      [/^Record (\d+) exceeds 512 columns\./, 'В записи $1 больше 512 полей.'],
      [/^Reference record (\d+) has a different width from the header\./,
        'Число полей в записи $1 образца отличается от числа заголовков.']
    ];
    for (const [pattern, replacement] of translations) {
      if (pattern.test(error.message)) {
        return replacement.includes('$') ? error.message.replace(pattern, replacement) : replacement;
      }
    }
    const match = error.message.match(/^(.+) in record (\d+), column (\d+)\.$/);
    if (!match) return error.message;
    const reason = {
      'Unexpected quote': 'Лишняя кавычка',
      'Unclosed quote': 'Нет закрывающей кавычки',
      'Header longer than 256 characters': 'Заголовок длиннее 256 символов',
      'Unexpected text after a closing quote': 'Лишний текст после закрывающей кавычки'
    }[match[1]];
    return reason ? reason + '. Запись ' + match[2] + ', столбец ' + match[3] + '.' : error.message;
  }

  function note(side) {
    const source = sources[side];
    const label = source.name || t(source.kind || 'empty');
    byId(side + 'Note').textContent = label;
    byId(side + 'Note').title = label;
    byId(side + 'Sep').disabled = Boolean(source.json);
  }

  function updateLanguage() {
    document.documentElement.lang = lang ? 'ru' : 'en';
    byId('language').textContent = lang ? 'English' : 'Русский';
    byId('language').lang = lang ? 'en' : 'ru';
    document.querySelectorAll('[data-t]').forEach(el => { el.textContent = t(el.dataset.t); });
    for (const side of sides) {
      const select = byId(side + 'Sep');
      const current = select.value;
      select.replaceChildren(...Array.from(separators, ([value, key]) => new Option(t(key), value)));
      select.value = current;
      byId(side).placeholder = t('paste');
      note(side);
    }
  }

  function resetReport() {
    byId('feedback').textContent = '';
    byId('report').hidden = true;
    byId('details').replaceChildren();
    byId('repair').hidden = true;
  }

  function setInput(side, text, source) {
    revisions[side]++;
    sources[side] = source;
    byId(side).value = text;
    byId(side + 'Sep').value = source.json ? api.parseContract(text).delimiter : '';
    note(side);
    resetReport();
  }

  function heading(state, title, counts = '') {
    byId('report').dataset.state = state;
    byId('report').hidden = false;
    byId('status').textContent = title;
    byId('counts').textContent = counts;
  }

  function element(tag, text) {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  }

  function finding(label, ...parts) {
    const row = document.createElement('div');
    row.className = 'finding';
    const detail = document.createElement('div');
    detail.append(...parts);
    row.append(element('strong', label), detail);
    byId('details').append(row);
  }

  function reportError(side, error) {
    resetReport();
    heading('error', t('error'));
    finding(t(side), errorText(error));
  }

  function render(result) {
    const { ok, rows, expected, actual, issues } = result;
    heading(ok ? 'ok' : 'diff', t(ok ? 'success' : 'differences'),
      `${t('rows')} · ${rows}   /   ${t('columns')} · ${actual.columns.length}`);
    const names = list => element('code', list.map(name => JSON.stringify(name)).join(', '));
    for (const item of issues) {
      const label = t(item.code);
      if (item.code === 'delimiter') {
        finding(label, t(separators.get(expected.delimiter)), ' → ', t(separators.get(actual.delimiter)));
      } else if (item.code === 'order') {
        finding(label, names(item.before), ' → ', names(item.after));
      } else if (item.code === 'width') {
        const records = item.samples.map(s => `${t('record')} ${s.record} → ${s.fields}`);
        finding(label, `${t('total')}: ${item.count}. ${records.join(' · ')} (${t('expected')} ${actual.columns.length})`);
      } else {
        finding(label, names(item.columns));
      }
    }
    byId('repair').hidden = !showDemoFix;
  }

  function input(side) {
    const value = byId(side).value;
    if (!value) throw new Error(t('required'));
    if (new TextEncoder().encode(value).length > api.MAX_BYTES) throw new Error(t('fileError'));
    return value;
  }

  const options = side => ({ delimiter: byId(side + 'Sep').value || undefined });
  function baseline() {
    const text = input('reference');
    return sources.reference.json ? api.parseContract(text) : api.createContract(text, options('reference'));
  }

  function compare() {
    resetReport();
    let side = 'reference';
    try {
      const ref = baseline();
      side = 'candidate';
      render(api.check(ref, input(side), options(side)));
    } catch (error) {
      reportError(side, error);
    }
  }

  async function loadFile(side, files) {
    const ticket = ++revisions[side];
    const file = files[0];
    showDemoFix = false;
    resetReport();
    try {
      if (files.length !== 1 || file.size > api.MAX_BYTES) throw new Error(t('fileError'));
      const text = api.decode(await file.arrayBuffer());
      if (ticket !== revisions[side]) return;
      const json = side === 'reference' && /\.json$/i.test(file.name);
      if (json) api.parseContract(text);
      setInput(side, text, { name: file.name, json });
    } catch (error) {
      if (ticket !== revisions[side]) return;
      setInput(side, '', {});
      reportError(side, error);
    }
  }

  for (const side of sides) {
    const picker = byId(side + 'File');
    const pane = byId(side + 'Pane');
    byId(side + 'Open').onclick = () => picker.click();
    picker.onchange = () => {
      if (picker.files.length) loadFile(side, Array.from(picker.files));
      picker.value = '';
    };
    pane.ondragover = event => { event.preventDefault(); pane.classList.add('over'); };
    pane.ondragleave = () => pane.classList.remove('over');
    pane.ondrop = event => {
      event.preventDefault();
      pane.classList.remove('over');
      if (event.dataTransfer.files.length) loadFile(side, Array.from(event.dataTransfer.files));
    };
    byId(side).oninput = () => {
      revisions[side]++;
      const value = byId(side).value;
      sources[side] = { kind: value ? 'typed' : 'empty',
        json: side === 'reference' && value.trimStart().startsWith('{') && value.includes('"version"') };
      note(side);
      showDemoFix = false;
      resetReport();
    };
    byId(side + 'Sep').onchange = () => { showDemoFix = false; resetReport(); };
  }

  byId('language').onclick = () => {
    lang = 1 - lang;
    const recheck = !byId('report').hidden;
    updateLanguage();
    resetReport();
    if (recheck) compare();
  };
  byId('compare').onclick = compare;
  byId('clear').onclick = () => {
    showDemoFix = false;
    sides.forEach(side => setInput(side, '', {}));
    byId('reference').focus();
  };
  byId('demo').onclick = () => {
    sides.forEach(side => setInput(side, example[side], { kind: 'sample' }));
    showDemoFix = true;
    compare();
  };
  byId('fix').onclick = () => {
    setInput('candidate', example.fixed, { kind: 'sample' });
    showDemoFix = false;
    compare();
  };
  byId('save').onclick = () => {
    try {
      const json = JSON.stringify(baseline(), null, 2) + '\n';
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
      link.download = 'columntrail.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 15000);
      byId('feedback').textContent = t('saved');
    } catch (error) {
      reportError('reference', error);
    }
  };
  updateLanguage();
  byId('demo').click();
})();
