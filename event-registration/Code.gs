const SHEET_NAME = 'Заявки';

/** Однократно запустите setup(), чтобы создать таблицу на Google Диске. */
function setup() {
  const properties = PropertiesService.getScriptProperties();
  let spreadsheetId = properties.getProperty('SPREADSHEET_ID');
  if (!spreadsheetId) {
    const spreadsheet = SpreadsheetApp.create('Заявки на мероприятия');
    spreadsheetId = spreadsheet.getId();
    properties.setProperty('SPREADSHEET_ID', spreadsheetId);
  }
  const spreadsheet = SpreadsheetApp.openById(spreadsheetId);
  let sheet = spreadsheet.getSheetByName(SHEET_NAME);
  if (!sheet) sheet = spreadsheet.getSheets()[0].setName(SHEET_NAME);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(['Дата и время', 'ФИО ребёнка', 'Выбранные мероприятия']);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, 3).setFontWeight('bold');
  }
  Logger.log('Таблица создана: ' + spreadsheet.getUrl());
  return spreadsheet.getUrl();
}

/** Принимает заявки от веб формы и добавляет их отдельной строкой. */
function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents);
    const childName = String(data.childName || '').trim();
    const events = Array.isArray(data.events) ? data.events.map(String) : [];
    if (childName.length < 2 || childName.length > 150 || events.length === 0) {
      return jsonResponse({ ok: false, error: 'Укажите ФИО ребёнка и выберите мероприятие.' });
    }
    const spreadsheetId = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
    if (!spreadsheetId) throw new Error('Сначала запустите setup().');
    const sheet = SpreadsheetApp.openById(spreadsheetId).getSheetByName(SHEET_NAME);
    sheet.appendRow([new Date(), childName, events.join(', ')]);
    return jsonResponse({ ok: true });
  } catch (error) {
    return jsonResponse({ ok: false, error: String(error) });
  }
}

function jsonResponse(value) {
  return ContentService.createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}
