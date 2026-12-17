import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import prettier from 'eslint-config-prettier';
import globals from 'globals';

const SQL_TEMPLATE =
  'TemplateLiteral[quasis.0.value.raw=/^\\s*(SELECT|INSERT|UPDATE|DELETE|CREATE|DROP|ALTER|PRAGMA|BEGIN)\\b/i]';

// u2（src/calc/）で禁じる、number への変換（型が見えなくても書けるもの。T19）。
const CALC_SYNTAX_BANS = [
  {
    selector: 'CallExpression[callee.name=/^(Number|parseFloat|parseInt)$/]',
    message: 'number への変換を使わない。10 進の値は decimal.js で扱う（NFR1.3）。',
  },
  {
    selector: "NewExpression[callee.name='Number']",
    message: 'number への変換を使わない（NFR1.3）。',
  },
  {
    selector:
      "CallExpression[callee.type='MemberExpression'][callee.object.name='Number'][callee.property.name=/^(parseFloat|parseInt)$/]",
    message: 'number への変換を使わない（NFR1.3）。',
  },
  {
    selector: "UnaryExpression[operator='+']",
    message: '単項の + で number に変えない（NFR1.3）。',
  },
  {
    selector: "CallExpression[callee.property.name='toNumber']",
    message: '.toNumber() を使わない（NFR1.3）。',
  },
];

// u8: 本番のコード（src/）から、開発用コマンド（tools/）を読み込まない（NFR8.73）。
const TOOLS_IMPORT_BAN = {
  group: ['**/tools', '**/tools/**'],
  message: 'src/ から tools/ を読み込まない（NFR8.73）。',
};

const NODE_BUILTIN_PATHS = [
  'fs',
  'path',
  'os',
  'child_process',
  'http',
  'https',
  'net',
  'crypto',
  'url',
  'util',
].map((name) => ({ name, message: 'src/calc/ は、Node の入出力の部品を使わない（NFR8.22）。' }));

export default tseslint.config(
  { ignores: ['node_modules/', 'dist/', 'coverage/', 'aidlc/', '.claude/', 'data/'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      'no-console': 'error',
      'no-debugger': 'error',
      eqeqeq: ['error', 'always'],
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      // SQL は、プレースホルダーだけで組み立てる（NFR8.13）。SQL のテンプレートリテラルを禁じる。
      'no-restricted-syntax': [
        'error',
        {
          selector: SQL_TEMPLATE,
          message: 'SQL をテンプレートリテラルで書かない。文字列とプレースホルダーを使う。',
        },
      ],
    },
  },
  {
    files: [
      'src/server/**/*.ts',
      'src/shared/**/*.ts',
      'tests/u1/server/**/*.ts',
      'tools/**/*.ts',
      '*.ts',
    ],
    languageOptions: { globals: globals.node },
  },
  {
    // u2（src/calc/）: 10 進の計算だけの部品。サーバー・画面・共通の部品・Node の入出力に依存しない（T15・T19）。
    // flat config は同じ規則を後のブロックで置き換えるので、全体の SQL の選択子をここにも写す。
    files: ['src/calc/**/*.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: SQL_TEMPLATE,
          message: 'SQL をテンプレートリテラルで書かない。文字列とプレースホルダーを使う。',
        },
        ...CALC_SYNTAX_BANS,
      ],
      'no-restricted-globals': [
        'error',
        { name: 'Math', message: '10 進の値には decimal.js の関数を使う（NFR1.3）。' },
        { name: 'process', message: 'src/calc/ は環境に触れない（NFR8.22）。' },
      ],
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '**/server',
                '**/server/**',
                '**/web',
                '**/web/**',
                '**/shared',
                '**/shared/**',
              ],
              message: 'src/calc/ は、サーバー・画面・共通の部品を読み込まない（T15）。',
            },
            {
              group: ['node:*'],
              message: 'src/calc/ は、Node の入出力の部品を使わない（NFR8.22）。',
            },
            TOOLS_IMPORT_BAN,
          ],
          paths: NODE_BUILTIN_PATHS,
        },
      ],
      'no-eval': 'error',
      'no-new-func': 'error',
      'no-implied-eval': 'error',
    },
  },
  {
    // u3: 10 進の値を number に変えない（T14）。マスタの処理と DecimalCodec に、src/calc/ と同じ禁止を掛ける。
    files: [
      'src/server/master/**/*.ts',
      'src/server/plan/**/*.ts',
      'src/server/slip/**/*.ts',
      'src/server/batch/**/*.ts',
      'src/server/report/**/*.ts',
      'src/server/db/decimalCodec.ts',
      // u8: 開発用コマンドにも同じ禁止を掛ける（整数の引数を持たないので、例外は置かない。NFR1.14）。
      'tools/**/*.ts',
      'tests/u8/**/*.ts',
    ],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: SQL_TEMPLATE,
          message: 'SQL をテンプレートリテラルで書かない。文字列とプレースホルダーを使う。',
        },
        ...CALC_SYNTAX_BANS,
      ],
    },
  },
  {
    // u3 の画面: HTML をそのまま差し込まない（NFR8.29）。React の通常の出力だけを使う。
    files: [
      'src/web/master/**/*.{ts,tsx}',
      'src/web/plan/**/*.{ts,tsx}',
      'src/web/slip/**/*.{ts,tsx}',
      'src/web/batch/**/*.{ts,tsx}',
      'src/web/report/**/*.{ts,tsx}',
    ],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: SQL_TEMPLATE,
          message: 'SQL をテンプレートリテラルで書かない。文字列とプレースホルダーを使う。',
        },
        {
          selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
          message: 'dangerouslySetInnerHTML を使わない（NFR8.29）。',
        },
      ],
    },
  },
  {
    // src/calc/ の外から、入口（src/calc/index.ts）以外を読み込まない（T15）。tests/u2 は対象外。
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/calc/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/calc/*', '!**/calc/index', '!**/calc/index.ts'],
              message: 'src/calc/ は、入口の index.ts だけを読み込む（T15）。',
            },
            TOOLS_IMPORT_BAN,
          ],
        },
      ],
    },
  },
  {
    files: [
      'tests/u2/**/*.ts',
      'tests/u3/server/**/*.ts',
      'tests/u3/support/**/*.ts',
      'tests/u3/timing/**/*.ts',
      'tests/u4/server/**/*.ts',
      'tests/u4/support/**/*.ts',
      'tests/u4/timing/**/*.ts',
      'tests/u5/server/**/*.ts',
      'tests/u5/support/**/*.ts',
      'tests/u5/timing/**/*.ts',
      'tests/u6/server/**/*.ts',
      'tests/u6/support/**/*.ts',
      'tests/u6/timing/**/*.ts',
      'tests/u7/server/**/*.ts',
      'tests/u7/support/**/*.ts',
      'tests/u7/timing/**/*.ts',
      'tests/u8/**/*.ts',
    ],
    languageOptions: { globals: globals.node },
  },
  {
    // u8: 出力は tools/common/output.ts の 1 ファイルを通す。console を使えるのはここだけ（NFR8.72）。
    files: ['tools/common/output.ts'],
    rules: { 'no-console': 'off' },
  },
  {
    files: ['tools/**/*.ts'],
    rules: { 'no-eval': 'error', 'no-new-func': 'error', 'no-implied-eval': 'error' },
  },
  {
    files: [
      'tests/u3/web/**/*.{ts,tsx}',
      'tests/u4/web/**/*.{ts,tsx}',
      'tests/u5/web/**/*.{ts,tsx}',
      'tests/u6/web/**/*.{ts,tsx}',
      'tests/u7/web/**/*.{ts,tsx}',
    ],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ['tests/u2/**/*.ts'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['src/web/**/*.{ts,tsx}', 'tests/u1/web/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
    },
  },
  {
    files: ['eslint.config.js'],
    languageOptions: { globals: globals.node },
  },
  prettier,
);
