// Jenkinsfile / Groovy 语法高亮：Monarch 词法 + 5 个经典编辑器主题
import type * as Monaco from 'monaco-editor';

type MonacoApi = typeof import('monaco-editor');

export const DEFAULT_EDITOR_THEME = 'jcv-light';

export interface EditorThemeOption {
  key: string;
  name: string;
  ref: string;
  swatch: string;
  base: 'vs' | 'vs-dark' | 'hc-light' | 'hc-black';
  rules: Monaco.editor.ITokenThemeRule[];
  colors: Record<string, string>;
}

/** 5 个经典语法高亮主题 */
export const EDITOR_THEMES: EditorThemeOption[] = [
  {
    key: 'jcv-light',
    name: '经典浅色',
    ref: 'VS Light',
    swatch: '#ffffff',
    base: 'vs',
    rules: [
      { token: 'comment', foreground: '008000', fontStyle: 'italic' },
      { token: 'keyword', foreground: '0000ff' },
      { token: 'function', foreground: '795e26' },
      { token: 'annotation', foreground: '267f99' },
      { token: 'string', foreground: 'a31515' },
      { token: 'string.escape', foreground: 'ee0000' },
      { token: 'number', foreground: '098658' },
      { token: 'variable', foreground: '001080' },
      { token: 'operator', foreground: '000000' },
      { token: 'delimiter', foreground: '000000' },
      { token: 'identifier', foreground: '001080' },
    ],
    colors: {
      'editor.background': '#ffffff',
      'editor.foreground': '#000000',
      'editorLineNumber.foreground': '#8e8e8e',
      'editorLineNumber.activeForeground': '#0b216f',
      'editor.lineHighlightBackground': '#f5f7fa',
      'editor.selectionBackground': '#add6ff',
      'editorCursor.foreground': '#000000',
    },
  },
  {
    key: 'jcv-dark',
    name: '经典深色',
    ref: 'VS Dark',
    swatch: '#1e1e1e',
    base: 'vs-dark',
    rules: [
      { token: 'comment', foreground: '6a9955', fontStyle: 'italic' },
      { token: 'keyword', foreground: '569cd6' },
      { token: 'function', foreground: 'dcdcaa' },
      { token: 'annotation', foreground: '4ec9b0' },
      { token: 'string', foreground: 'ce9178' },
      { token: 'string.escape', foreground: 'd7ba7d' },
      { token: 'number', foreground: 'b5cea8' },
      { token: 'variable', foreground: '9cdcfe' },
      { token: 'operator', foreground: 'd4d4d4' },
      { token: 'delimiter', foreground: 'd4d4d4' },
      { token: 'identifier', foreground: 'd4d4d4' },
    ],
    colors: {
      'editor.background': '#1e1e1e',
      'editor.foreground': '#d4d4d4',
      'editorLineNumber.foreground': '#858585',
      'editorLineNumber.activeForeground': '#c6c6c6',
      'editor.lineHighlightBackground': '#2a2d2e',
      'editor.selectionBackground': '#264f78',
      'editorCursor.foreground': '#aeafad',
    },
  },
  {
    key: 'monokai',
    name: 'Monokai',
    ref: '暗色 · 高饱和',
    swatch: '#272822',
    base: 'vs-dark',
    rules: [
      { token: 'comment', foreground: '75715e', fontStyle: 'italic' },
      { token: 'keyword', foreground: 'f92672' },
      { token: 'function', foreground: 'a6e22e' },
      { token: 'annotation', foreground: 'a6e22e' },
      { token: 'string', foreground: 'e6db74' },
      { token: 'string.escape', foreground: 'ae81ff' },
      { token: 'number', foreground: 'ae81ff' },
      { token: 'variable', foreground: 'fd971f' },
      { token: 'operator', foreground: 'f92672' },
      { token: 'delimiter', foreground: 'f8f8f2' },
      { token: 'identifier', foreground: 'f8f8f2' },
    ],
    colors: {
      'editor.background': '#272822',
      'editor.foreground': '#f8f8f2',
      'editorLineNumber.foreground': '#90908a',
      'editorLineNumber.activeForeground': '#c2c2bf',
      'editor.lineHighlightBackground': '#3e3d32',
      'editor.selectionBackground': '#49483e',
      'editorCursor.foreground': '#f8f8f0',
    },
  },
  {
    key: 'github',
    name: 'GitHub',
    ref: '浅色 · 清爽',
    swatch: '#f6f8fa',
    base: 'vs',
    rules: [
      { token: 'comment', foreground: '6e7781', fontStyle: 'italic' },
      { token: 'keyword', foreground: 'cf222e' },
      { token: 'function', foreground: '8250df' },
      { token: 'annotation', foreground: '8250df' },
      { token: 'string', foreground: '0a3069' },
      { token: 'string.escape', foreground: '116329' },
      { token: 'number', foreground: '0550ae' },
      { token: 'variable', foreground: '953800' },
      { token: 'operator', foreground: 'cf222e' },
      { token: 'delimiter', foreground: '24292f' },
      { token: 'identifier', foreground: '24292f' },
    ],
    colors: {
      'editor.background': '#ffffff',
      'editor.foreground': '#24292f',
      'editorLineNumber.foreground': '#8c959f',
      'editorLineNumber.activeForeground': '#24292f',
      'editor.lineHighlightBackground': '#f6f8fa',
      'editor.selectionBackground': '#b6e3ff',
      'editorCursor.foreground': '#24292f',
    },
  },
  {
    key: 'dracula',
    name: 'Dracula',
    ref: '暗色 · 紫调',
    swatch: '#282a36',
    base: 'vs-dark',
    rules: [
      { token: 'comment', foreground: '6272a4', fontStyle: 'italic' },
      { token: 'keyword', foreground: 'ff79c6' },
      { token: 'function', foreground: '50fa7b' },
      { token: 'annotation', foreground: '50fa7b' },
      { token: 'string', foreground: 'f1fa8c' },
      { token: 'string.escape', foreground: 'ff79c6' },
      { token: 'number', foreground: 'bd93f9' },
      { token: 'variable', foreground: '8be9fd' },
      { token: 'operator', foreground: 'ff79c6' },
      { token: 'delimiter', foreground: 'f8f8f2' },
      { token: 'identifier', foreground: 'f8f8f2' },
    ],
    colors: {
      'editor.background': '#282a36',
      'editor.foreground': '#f8f8f2',
      'editorLineNumber.foreground': '#6272a4',
      'editorLineNumber.activeForeground': '#f8f8f2',
      'editor.lineHighlightBackground': '#44475a',
      'editor.selectionBackground': '#44475a',
      'editorCursor.foreground': '#f8f8f2',
    },
  },
];

/** 注册 Jenkinsfile（Groovy 子集）语言与词法高亮 */
export function registerJenkinsfileLanguage(monaco: MonacoApi) {
  if (monaco.languages.getLanguages().some((l) => l.id === 'jenkinsfile')) return;
  monaco.languages.register({
    id: 'jenkinsfile',
    extensions: ['.jenkinsfile', '.groovy', '.gvy', '.gy', '.gsh'],
    aliases: ['Jenkinsfile', 'Groovy'],
  });
  monaco.languages.setLanguageConfiguration('jenkinsfile', {
    comments: { lineComment: '//', blockComment: ['/*', '*/'] },
    brackets: [['{', '}'], ['[', ']'], ['(', ')']],
    autoClosingPairs: [
      { open: '{', close: '}' },
      { open: '[', close: ']' },
      { open: '(', close: ')' },
      { open: "'", close: "'" },
      { open: '"', close: '"' },
      { open: '/*', close: '*/' },
    ],
    surroundingPairs: [
      { open: '{', close: '}' },
      { open: '[', close: ']' },
      { open: '(', close: ')' },
      { open: "'", close: "'" },
      { open: '"', close: '"' },
    ],
    folding: { markers: { start: /^\s*(pipeline|stages|stage|steps|post|parallel|matrix)\b.*\{$/, end: /^\s*\}$/ } },
  });
  monaco.languages.setMonarchTokensProvider('jenkinsfile', jenkinsfileMonarch);
}

const jenkinsfileMonarch: Monaco.languages.IMonarchLanguage = {
  defaultToken: '',
  tokenPostfix: '',

  keywords: [
    // Groovy 关键字
    'abstract', 'as', 'assert', 'boolean', 'break', 'byte', 'case', 'catch', 'char', 'class', 'const', 'continue',
    'def', 'default', 'do', 'double', 'else', 'enum', 'extends', 'false', 'final', 'finally', 'float', 'for', 'goto',
    'if', 'implements', 'import', 'in', 'instanceof', 'int', 'interface', 'long', 'native', 'new', 'null', 'package',
    'private', 'protected', 'public', 'return', 'short', 'static', 'strictfp', 'super', 'switch', 'synchronized',
    'this', 'throw', 'throws', 'transient', 'true', 'try', 'void', 'volatile', 'while',
    // Jenkins Declarative Pipeline 关键字
    'pipeline', 'agent', 'stages', 'stage', 'steps', 'post', 'environment', 'options', 'parameters', 'triggers',
    'tools', 'when', 'input', 'parallel', 'matrix', 'axes', 'script', 'expression', 'allOf', 'anyOf', 'not',
    'beforeAgent', 'beforeInput', 'beforeOptions', 'always', 'success', 'failure', 'unstable', 'changed', 'aborted',
    'fixed', 'regression', 'cleanup', 'any', 'none', 'label', 'docker', 'dockerfile', 'kubernetes', 'node',
    'buildDiscarder', 'disableConcurrentBuilds', 'disableResume', 'newContainerPerStage', 'skipDefaultCheckout',
    'skipStagesAfterUnstable', 'timeout', 'retry', 'timestamps', 'ansiColor', 'cron', 'pollSCM', 'upstream',
    'credentials', 'string', 'text', 'booleanParam', 'choice', 'password', 'file', 'run', 'dir', 'tool', 'jdk',
    'maven', 'gradle', 'ant', 'go', 'nodejs', 'library', 'libraries',
  ],

  builtins: [
    // 常用 Jenkins Pipeline 步骤
    'sh', 'bat', 'powershell', 'pwsh', 'checkout', 'echo', 'error', 'sleep', 'archiveArtifacts', 'junit',
    'stash', 'unstash', 'deleteDir', 'cleanWs', 'withCredentials', 'usernamePassword', 'sshUserPrivateKey',
    'certificate', 'writeFile', 'readFile', 'readJSON', 'writeJSON', 'httpRequest', 'emailext', 'mail',
    'publishHTML', 'build', 'catchError', 'warnError', 'milestone', 'withEnv', 'withDockerRegistry',
    'withDockerContainer', 'wrap', 'step', 'quietPeriod', 'rateLimitBuilds', 'durabilityHint', 'parallel',
  ],

  tokenizer: {
    root: [
      [/[ \t\r\n]+/, ''],
      [/\/\/.*$/, 'comment'],
      [/\/\*/, 'comment', '@blockComment'],
      [/@[a-zA-Z_][\w.]*/, 'annotation'],
      [/'{3}/, 'string', '@tripleSingle'],
      [/"{3}/, 'string', '@tripleDouble'],
      [/'/, 'string', '@singleString'],
      [/"/, 'string', '@doubleString'],
      [/\b0[xX][0-9a-fA-F_]+[lLgG]?\b/, 'number'],
      [/\b\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d+)?[lLgGfFdD]?\b/, 'number'],
      [/\.[0-9][\d_]*(?:[eE][+-]?\d+)?[fFdDgG]?\b/, 'number'],
      [/[a-zA-Z_$][\w$]*(?=\s*\()/, {
        cases: { '@keywords': 'keyword', '@builtins': 'function', '@default': 'function' },
      }],
      [/[a-zA-Z_$][\w$]*/, {
        cases: { '@keywords': 'keyword', '@builtins': 'function', '@default': 'identifier' },
      }],
      [/[{}]/, 'delimiter'],
      [/[\[\]]/, 'delimiter'],
      [/[()]/, 'delimiter'],
      [/[;.,:]/, 'delimiter'],
      [/[=><!~?:&|+\-*/^%]+/, 'operator'],
    ],
    blockComment: [
      [/[^/*]+/, 'comment'],
      [/\*\//, 'comment', '@pop'],
      [/[/*]/, 'comment'],
    ],
    singleString: [
      [/\\./, 'string.escape'],
      [/'/, 'string', '@pop'],
      [/[^\\']+/, 'string'],
      [/\\/, 'string'],
    ],
    doubleString: [
      [/\\./, 'string.escape'],
      [/\$\{/, { token: 'variable', next: '@gstringExpr' }],
      [/\$[a-zA-Z_][\w.]*/, 'variable'],
      [/"/, 'string', '@pop'],
      [/[^\\"$]+/, 'string'],
      [/[$]/, 'string'],
      [/\\/, 'string'],
    ],
    tripleSingle: [
      [/\\./, 'string.escape'],
      [/'''/, 'string', '@pop'],
      [/[^\\']+/, 'string'],
      [/'/, 'string'],
      [/\\/, 'string'],
    ],
    tripleDouble: [
      [/\\./, 'string.escape'],
      [/\$\{/, { token: 'variable', next: '@gstringExpr' }],
      [/\$[a-zA-Z_][\w.]*/, 'variable'],
      [/"""/, 'string', '@pop'],
      [/[^\\"$]+/, 'string'],
      [/["$]/, 'string'],
      [/\\/, 'string'],
    ],
    gstringExpr: [
      [/\}/, { token: 'variable', next: '@pop' }],
      [/[^}]+/, 'variable'],
    ],
  },
};

/** 向 Monaco 注册全部语法高亮主题 */
export function defineEditorThemes(monaco: MonacoApi) {
  for (const t of EDITOR_THEMES) {
    monaco.editor.defineTheme(t.key, {
      base: t.base,
      inherit: true,
      rules: t.rules,
      colors: t.colors,
    });
  }
}
