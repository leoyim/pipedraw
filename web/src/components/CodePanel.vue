<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import * as monaco from 'monaco-editor';
import EditorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker';
import UiIcon from './UiIcon.vue';
import { store, importJenkinsfile, validateCode, saveDocument, exportJenkinsfile, toggleCodeExpand, togglePerspective, setEditorTheme, syncDocFromScript, invalidateScriptSync, regenerate } from '../store';
import { EDITOR_THEMES, registerJenkinsfileLanguage, defineEditorThemes } from '../editorThemes';
import { i18n, t } from '../i18n';

(self as unknown as { MonacoEnvironment: monaco.Environment }).MonacoEnvironment = { getWorker: () => new EditorWorker() };

// 注册 Jenkinsfile 语言词法与 5 个经典高亮主题（须在创建编辑器之前）
registerJenkinsfileLanguage(monaco);
defineEditorThemes(monaco);

const container = ref<HTMLDivElement | null>(null);
const importText = ref('');
const showImport = ref(false);
const themeOpen = ref(false);
/** 脚本编辑模式：Jenkinsfile 在左侧时允许直接编辑，并实时解析更新画布与配置 */
const editable = computed(() => store.perspective === 'script');
const liveError = ref('');
let editor: monaco.editor.IStandaloneCodeEditor | null = null;
let suppressEditorEvents = false;
let parseTimer: ReturnType<typeof setTimeout> | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let lastEditorCode = '';

function applyEditorTheme(key: string) {
  setEditorTheme(key);
  themeOpen.value = false;
}

function diagLine(zh: string, en: string, line?: number, message?: string): string {
  const label = i18n.lang === 'zh' ? zh : en;
  const loc = line ? (i18n.lang === 'zh' ? `（第 ${line} 行）` : ` (line ${line})`) : '';
  return `${label}${loc}${i18n.lang === 'zh' ? '：' : ': '}${message ?? ''}`;
}

function onDocClickForTheme(e: MouseEvent) {
  const el = e.target as HTMLElement;
  if (themeOpen.value && !el.closest('.code-theme-wrap')) themeOpen.value = false;
}

/** 以程序方式更新编辑器内容（不触发脚本→IR 的实时解析） */
function setEditorValue(val: string) {
  if (!editor || editor.getValue() === val) return;
  suppressEditorEvents = true;
  try { editor.setValue(val); } finally { suppressEditorEvents = false; }
}

/** 脚本防抖解析：更新 IR，画布与流水线配置随 store.doc 实时渲染 */
async function runLiveParse(text: string) {
  if (!editable.value) return;
  const res = await syncDocFromScript(text);
  if (res.stale || !editable.value) return;
  liveError.value = res.ok ? '' : (res.error ?? t('解析失败'));
}

onMounted(() => {
  editor = monaco.editor.create(container.value!, {
    value: store.code,
    language: 'jenkinsfile',
    theme: store.editorTheme,
    readOnly: !editable.value,
    minimap: { enabled: false },
    fontSize: 12,
    lineNumbers: 'on',
    scrollBeyondLastLine: false,
    automaticLayout: true,
    folding: true,
  });
  editor.onDidChangeModelContent(() => {
    if (suppressEditorEvents || !editable.value || !editor) return;
    const val = editor.getValue();
    lastEditorCode = val;
    store.code = val;
    store.dirty = true;
    if (parseTimer) clearTimeout(parseTimer);
    parseTimer = setTimeout(() => { runLiveParse(val); }, 300);
  });
  document.addEventListener('click', onDocClickForTheme);
});

// 语法高亮主题切换
watch(() => store.editorTheme, (val) => monaco.editor.setTheme(val));

// 进入/退出脚本编辑模式：切换可编辑状态；两侧切换时都用最新有效 IR 同步脚本
watch(editable, (canEdit) => {
  editor?.updateOptions({ readOnly: !canEdit });
  liveError.value = '';
  if (parseTimer) { clearTimeout(parseTimer); parseTimer = null; }
  if (timer) { clearTimeout(timer); timer = null; }
  if (canEdit) {
    // 进入脚本编辑：先按最新画布 IR 刷新脚本，再聚焦编辑器
    regenerate().finally(() => {
      if (!editable.value) return;
      setEditorValue(store.code);
      editor?.focus();
    });
  } else {
    // 退出脚本编辑：丢弃未完成解析，按最新有效 IR 重新生成脚本
    regenerate();
  }
});

// 代码变化 → 更新编辑器（编辑模式下自身输入回写时为空操作，避免打断输入）
watch(() => store.code, (val) => {
  if (editable.value && val === lastEditorCode) return;
  setEditorValue(val);
});

// IR 变化（防抖生成）→ 更新代码：
// 脚本解析写回的 IR 不回写脚本；画布 / 流水线配置的改动（脚本模式下也可修改配置）照常回写脚本
let lastScriptSyncTick = 0;
watch(
  () => store.doc,
  () => {
    if (editable.value && store.scriptSyncTick !== lastScriptSyncTick) {
      lastScriptSyncTick = store.scriptSyncTick;
      return;
    }
    if (editable.value) {
      // 脚本模式下配置修改优先：丢弃未完成 / 进行中的脚本解析，随后按最新 IR 回写脚本
      if (parseTimer) { clearTimeout(parseTimer); parseTimer = null; }
      invalidateScriptSync();
      liveError.value = '';
    }
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { regenerate(); }, 400);
  },
  { deep: true },
);

async function doImport() {
  const ok = await importJenkinsfile(importText.value);
  if (ok) { importText.value = ''; showImport.value = false; }
}

/** 画布滚动联动：把脚本面板滚动到指定 stage 对应的 Jenkinsfile 代码位置 */
function scrollToStage(name: string) {
  if (!editor || !name) return;
  const lines = editor.getValue().split('\n');
  const idx = lines.findIndex((l) => l.includes(`stage('${name}')`) || l.includes(`stage("${name}")`));
  if (idx < 0) return;
  const lineNumber = idx + 1;
  try {
    const top = editor.getTopForLineNumber(lineNumber);
    editor.setScrollTop(Math.max(0, top - 120));
  } catch {
    editor.setPosition({ lineNumber, column: 1 });
  }
}

defineExpose({ scrollToStage });

function toggleImport() {
  showImport.value = !showImport.value;
  if (showImport.value) { store.codeVisible = true; store.codeExpanded = true; }
}

onBeforeUnmount(() => {
  if (parseTimer) clearTimeout(parseTimer);
  if (timer) clearTimeout(timer);
  document.removeEventListener('click', onDocClickForTheme);
  editor?.dispose();
});
</script>

<template>
  <div class="code-panel">
    <div class="code-head">
      <!-- 折叠箭头始终显示：面板固定驻留，点击折叠为细条 / 展开 -->
      <button class="sa-btn" style="margin-right:2px"
              :title="store.codeExpanded ? t('收起为细条') : t('展开面板')" @click="toggleCodeExpand">
        <UiIcon :name="store.codeExpanded ? 'down' : 'up'" :size="14" />
      </button>
      <span class="title"><UiIcon name="code" :size="13" style="color:var(--primary)" /> <span class="title-text">Jenkinsfile</span></span>
      <span
        class="status"
        :class="(editable ? liveError : store.genError) ? 'err' : 'ok'"
        :title="editable ? (liveError || t('脚本实时同步到画布')) : ''"
      >
        {{ editable ? (liveError ? t('解析失败') : t('实时同步')) : (store.genError ? t('生成失败') : t('已同步')) }}
      </span>
      <span class="spacer" style="flex:1" />
      <!-- 语法高亮主题选择 -->
      <div class="code-theme-wrap">
        <button class="ch-btn" :class="{ on: themeOpen }" :title="t('语法高亮主题')" @click="themeOpen = !themeOpen">
          <UiIcon name="droplet" :size="14" />
        </button>
        <transition name="picker">
          <div v-if="themeOpen" class="theme-menu code-theme-menu">
            <div class="theme-menu-title">{{ t('语法高亮主题') }}</div>
            <button
              v-for="th in EDITOR_THEMES" :key="th.key" class="theme-opt" :class="{ active: store.editorTheme === th.key }"
              @click="applyEditorTheme(th.key)"
            >
              <span class="swatch" :style="{ background: th.swatch }" />
              <span class="t-body">
                <span class="t-name">{{ t(th.name) }}</span>
                <span class="t-ref">{{ t(th.ref) }}</span>
              </span>
              <span v-if="store.editorTheme === th.key" class="t-check"><UiIcon name="check" :size="13" /></span>
            </button>
          </div>
        </transition>
      </div>
      <!-- 从右往左：保存 / 校验 / 切换 / 导入 / 导出 -->
      <button class="ch-btn" :title="t('导出 Jenkinsfile 为 .groovy 文件')" @click="exportJenkinsfile"><UiIcon name="download" :size="14" /></button>
      <button class="ch-btn" :title="t('导入 Jenkinsfile 解析到画布')" @click="toggleImport" :class="{ on: showImport }"><UiIcon name="upload" :size="14" /></button>
      <button
        class="ch-btn" :title="t('切换脚本 / 图形界面位置')" @click="togglePerspective"
      >
        <UiIcon name="swap" :size="14" />
      </button>
      <button class="ch-btn" :title="t('校验（本地 + Jenkins 官方 Linter）')" @click="validateCode"><UiIcon name="measure" :size="14" /></button>
      <button class="ch-btn accent" :title="t('保存（Ctrl+S）')" @click="saveDocument()"><UiIcon name="save" :size="14" /></button>
    </div>

    <div v-if="editable && liveError" class="live-error">
      <UiIcon name="x" :size="11" /> {{ liveError }}
    </div>

    <div class="diag" v-if="store.validateResult">
      <div class="diag-item ok" v-if="store.validateResult.local.parseable && !store.validateResult.local.errors.length">
        {{ t('✓ 本地结构解析通过') }}
      </div>
      <div v-for="(e, i) in store.validateResult.local.errors" :key="'le' + i" class="diag-item err">
        {{ diagLine('本地错误', 'Local error', e.line, e.message) }}
      </div>
      <div v-for="(w, i) in store.validateResult.local.warnings" :key="'lw' + i" class="diag-item warn">
        {{ diagLine('本地警告', 'Local warning', w.line, w.message) }}
      </div>
      <div class="diag-item ok" v-if="store.validateResult.jenkins.executed && store.validateResult.jenkins.valid">
        {{ t('✓ Jenkins 官方 Linter 校验通过') }}
      </div>
      <div v-for="(e, i) in store.validateResult.jenkins.errors" :key="'je' + i" class="diag-item err">
        {{ diagLine('Jenkins', 'Jenkins', e.line, e.message) }}
      </div>
      <div v-for="(w, i) in store.validateResult.jenkins.warnings" :key="'jw' + i" class="diag-item warn">
        {{ diagLine('Jenkins', 'Jenkins', w.line, w.message) }}
      </div>
      <div class="diag-item warn" v-if="!store.validateResult.jenkins.executed">
        {{ t('Jenkins Linter 不可达（本地解析结果仍有效）') }}
      </div>
    </div>

    <div class="code-container" ref="container" />

    <div v-if="showImport" class="import-area">
      <textarea v-model="importText" :placeholder="t('粘贴 Jenkinsfile，解析后渲染为可视化画布（支持 Declarative 子集；未知步骤 / Scripted 语法将原样保留为不可编辑节点）')" />
      <div style="margin-top: 6px; display: flex; gap: 8px;">
        <button class="btn small primary" :disabled="store.importing || !importText.trim()" @click="doImport">
          {{ store.importing ? t('解析中…') : t('解析并渲染到画布') }}
        </button>
        <button class="btn small" @click="showImport = false">{{ t('取消') }}</button>
      </div>
    </div>
  </div>
</template>
