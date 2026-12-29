const columns = ['subject', 'question_text', 'option_a', 'option_b', 'option_c', 'option_d', 'correct_option', 'explanation'];
const required = columns.slice(0, -1);

export const csvTemplate = columns.join(',') + '\r\nEnglish,"Which word is a noun?",Quickly,Book,Under,They,B,"Book names a thing."\r\n';
export const maxBatchSize = 500;

export function parseQuestionsCsv(source, subjects) {
  const [header = [], ...rows] = readCsv(source);
  const names = header.map(value => value.trim().toLowerCase());
  if (new Set(names).size !== names.length || required.some(name => !names.includes(name)) ||
      names.some(name => !columns.includes(name))) {
    throw new Error('Use the column names in the CSV template. Include each required column once.');
  }
  if (!rows.length || rows.length > maxBatchSize) {
    throw new Error(`Each CSV must contain 1 to ${maxBatchSize} questions.`);
  }
  return rows.map((row, index) => {
    if (row.length !== names.length) throw new Error(`CSV record ${index + 2} has the wrong number of columns.`);
    const values = Object.fromEntries(names.map((name, position) => [name, row[position].trim()]));
    const subject = subjects.find(item =>
      [item.name, item.label].some(name => name.toLowerCase() === values.subject.toLowerCase())
    );
    if (!subject || required.some(name => !values[name]) || !/^[A-D]$/i.test(values.correct_option)) {
      throw new Error(`CSV record ${index + 2} needs a supported subject, question text, four options and a correct answer from A to D.`);
    }
    const { subject: subjectName, ...fields } = values;
    return {
      ...fields,
      subject_id: subject.id,
      correct_option: fields.correct_option.toUpperCase(),
      explanation: fields.explanation || null,
      is_published: false,
    };
  });
}

function readCsv(source) {
  const text = source.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  let closedQuote = false;
  function finishField() {
    row.push(field);
    field = '';
    closedQuote = false;
  }
  function finishRow() {
    // Ignore blank lines while validating records with explicit fields.
    if (row.length || closedQuote || field.trim()) {
      finishField();
      rows.push(row);
    }
    row = [];
    field = '';
  }
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (quoted) {
      if (char !== '"') field += char;
      else if (text[index + 1] === '"') {
        field += '"';
        index++;
      } else {
        quoted = false;
        closedQuote = true;
      }
    } else if (char === ',') {
      finishField();
    } else if (char === '\r' || char === '\n') {
      finishRow();
      if (char === '\r' && text[index + 1] === '\n') index++;
    } else if (char === '"' && !field && !closedQuote) {
      quoted = true;
    } else if (char === '"' || closedQuote) {
      throw new Error('The CSV contains misplaced quotation marks. Quote fields that contain commas or line breaks.');
    } else {
      field += char;
    }
  }
  if (quoted) throw new Error('The CSV contains an unclosed quoted field.');
  finishRow();
  return rows;
}
