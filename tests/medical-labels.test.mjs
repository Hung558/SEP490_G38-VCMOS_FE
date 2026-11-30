import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import * as medical from '../src/services/MedicalRecordService/helpers.ts';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const parse = path => {
  const text = read(path);
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  const nodes = [];
  const visit = node => {
    nodes.push(node);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return { text, source, nodes };
};
const form = parse('src/pages/ExamRecord/components/SoapForm.tsx');
const view = parse('src/components/medical/MedicalRecordView.tsx');
const labels = [
  'Triệu chứng chủ quan',
  'Kết quả khám lâm sàng',
  'Chẩn đoán',
  'Phác đồ điều trị',
];

// Inspect text, not comments, internal identifiers, class names or API keys.
test('medical screen copy contains no SOAP acronym or letter-only prefixes', () => {
  const violations = [];
  const scan = directory => {
    for (const entry of readdirSync(new URL(directory, root), {
      withFileTypes: true,
    })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) scan(path);
      else if (/\.tsx?$/.test(path)) {
        const { source, nodes } = parse(path);
        for (const node of nodes) {
          if (
            ts.isStringLiteral(node) ||
            ts.isNoSubstitutionTemplateLiteral(node) ||
            ts.isTemplateHead(node) ||
            ts.isTemplateMiddle(node) ||
            ts.isTemplateTail(node) ||
            ts.isJsxText(node)
          ) {
            if (
              /\bSOAP\b|\b[SOAP](?:\s*[-·/]\s*[SOAP])+\b|^\s*[SOAP]\s*(?:[·:]|$)/.test(
                node.text
              )
            ) {
              const { line } = source.getLineAndCharacterOfPosition(
                node.getStart(source)
              );
              violations.push(`${path}:${line + 1}: ${node.text.trim()}`);
            }
          }
        }
      }
    }
  };
  for (const directory of [
    'src/components/medical',
    'src/pages/ExamRecord',
    'src/pages/PetProfile/components',
  ])
    scan(directory);
  assert.deepEqual(violations, []);
});

test('editable and locked form fields use Vietnamese labels with unchanged field names', () => {
  const fields = form.nodes.filter(
    node =>
      ts.isJsxOpeningElement(node) &&
      node.tagName.getText(form.source) === 'Form.Item' &&
      node.attributes.properties.some(
        attr =>
          attr.name?.getText(form.source) === 'name' &&
          attr.initializer?.getText(form.source) === '{field.key}'
      )
  );
  assert.equal(fields.length, 2, 'locked and editable branches remain');
  for (const field of fields) {
    const label = field.attributes.properties.find(
      attr => attr.name?.getText(form.source) === 'label'
    );
    assert.equal(label?.initializer?.getText(form.source), '{field.label}');
  }
  for (const page of [form, view]) {
    assert.ok(
      !page.nodes.some(
        node =>
          ts.isPropertyAccessExpression(node) && node.name.text === 'letter'
      )
    );
  }
  assert.match(form.text, /field\.key === SOAP_LOCKED_FIELD/);
  assert.match(form.text, /readOnly\s+aria-readonly/);
  assert.match(form.text, /maxLength=\{SOAP_TEXT_MAX\}/);
});

test('record modal, exam section and pet timeline use a plain medical record title', () => {
  assert.match(
    read('src/components/medical/MedicalRecordModal.tsx'),
    /<span>Bệnh án<\/span>/
  );
  assert.ok(
    form.nodes.some(
      node => ts.isJsxText(node) && node.text.trim() === 'Bệnh án'
    )
  );
  assert.match(
    read('src/pages/PetProfile/components/PetTimeline.tsx'),
    /title="Bệnh án"/
  );
});

test('completion warning explains the three required medical sections without letter codes', () => {
  const warning = form.nodes.find(
    node =>
      ts.isCallExpression(node) &&
      node.expression.getText(form.source) === 'toast.error' &&
      ts.isStringLiteral(node.arguments[0]) &&
      node.arguments[0].text.startsWith('Vui lòng nhập đủ')
  );
  assert.ok(warning, 'the missing-field toast still exists');
  for (const label of labels.slice(1)) {
    assert.ok(
      warning.arguments[0].text
        .toLocaleLowerCase('vi')
        .includes(label.toLocaleLowerCase('vi'))
    );
  }
  assert.doesNotMatch(form.text, /\bMSG_SOAP_REQUIRED\b/);
  assert.match(form.text, /findMissingSoapFields\(values\)/);
  assert.match(form.text, /errors: \['Bắt buộc nhập khi hoàn tất ca khám'\]/);
});

test('read-only record renders Vietnamese labels and original values, never letter badges', () => {
  const require = createRequire(import.meta.url);
  const compiled = ts.transpileModule(view.text, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  }).outputText;
  const module = { exports: {} };
  runInNewContext(compiled, {
    module,
    exports: module.exports,
    require: name =>
      name === '@/services/MedicalRecordService' ? medical : require(name),
  });
  const record = {
    subjectiveNote: 'Bé gãi tai',
    objectiveNote: 'Tai đỏ',
    assessment: 'Viêm tai',
    plan: 'Vệ sinh tai',
    notes: 'Tái khám sau 5 ngày',
    prescriptions: [],
    status: 'Draft',
  };
  const html = renderToStaticMarkup(
    createElement(module.exports.default, {
      record,
      showHeader: false,
    })
  );
  const text = html.replace(/<[^>]*>/g, '');
  for (const label of labels) assert.ok(text.includes(label), label);
  for (const key of [
    'subjectiveNote',
    'objectiveNote',
    'assessment',
    'plan',
    'notes',
  ]) {
    assert.ok(text.includes(record[key]), key);
  }
  assert.doesNotMatch(text, /\bSOAP\b/);
  assert.doesNotMatch(html, />[SOAP]</);
  assert.doesNotMatch(html, /soap-letter/);
  assert.ok(text.includes('Không kê thuốc'));
});

test('internal medical keys, metadata, required sections and payload semantics are unchanged', () => {
  assert.deepEqual(
    medical.SOAP_FIELDS.map(field => [field.key, field.letter, field.label]),
    [
      ['subjectiveNote', 'S', labels[0]],
      ['objectiveNote', 'O', labels[1]],
      ['assessment', 'A', labels[2]],
      ['plan', 'P', labels[3]],
    ]
  );
  assert.equal(medical.SOAP_LOCKED_FIELD, 'subjectiveNote');
  assert.equal(medical.SOAP_TEXT_MAX, 3000);
  assert.deepEqual(medical.findMissingSoapFields({}), [
    'objectiveNote',
    'assessment',
    'plan',
  ]);
  const values = {
    subjectiveNote: ' Hệ thống tự điền ',
    objectiveNote: ' Khám ',
    assessment: ' Chẩn đoán ',
    plan: ' Điều trị ',
    notes: ' Dặn dò ',
    weight: 5,
    prescriptions: [],
  };
  const expected = {
    objectiveNote: 'Khám',
    assessment: 'Chẩn đoán',
    plan: 'Điều trị',
    notes: 'Dặn dò',
    weight: 5,
    prescriptions: [],
  };
  assert.deepEqual(medical.buildMedicalRecordPayload(values), expected);
  assert.deepEqual(medical.buildCompleteMedicalRecordPayload(values), expected);
  assert.deepEqual(medical.findMissingSoapFields(values), []);
});
