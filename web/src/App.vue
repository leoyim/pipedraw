<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, computed, watch } from 'vue';
import CanvasTree from './components/CanvasTree.vue';
import PropertyPanel from './components/PropertyPanel.vue';
import CodePanel from './components/CodePanel.vue';
import ComponentPicker from './components/ComponentPicker.vue';
import PipelineSettings from './components/PipelineSettings.vue';
import UiIcon from './components/UiIcon.vue';
import {
  store, newDocument, loadDocument, saveDocument, validateCode, select, toggleCodeVisible,
  openPipelineSettings, closePipelineSettings, closePicker,
  setTheme, THEMES,
} from './store';
import { i18n, toggleLang, t, tf } from './i18n';
import { api } from './api';
import type { IRStage, IRStepNode } from './ir/types';

const docList = ref<{ id: string; name: string; revision: number; updatedAt: string }[]>([]);
const jenkinsOk = ref<boolean | null>(null);
const codePanelRef = ref<InstanceType<typeof CodePanel> | null>(null);

// ── 画布 ⇄ 脚本滚动联动 ──
// 滚动画布时，脚本面板同步滚动到当前可见 stage 对应的 Jenkinsfile 代码位置。
let syncRaf = 0;
function activeStageName(): string {
  const wrap = document.querySelector('.canvas-wrap') as HTMLElement | null;
  if (!wrap) return '';
  const top = wrap.getBoundingClientRect().top;
  let best = { name: '', dist: Number.POSITIVE_INFINITY };
  for (const node of Array.from(document.querySelectorAll('.stage-node'))) {
    const rect = node.getBoundingClientRect();
    if (rect.bottom < top || rect.top > top + wrap.clientHeight) continue;
    const name = (node.querySelector('.node-name-input') as HTMLInputElement | null)?.value ?? '';
    if (!name) continue;
    const dist = Math.abs(rect.top - top - 20);
    if (dist < best.dist) best = { name, dist };
  }
  return best.name;
}
function syncCodeScroll() {
  const name = activeStageName();
  if (name) codePanelRef.value?.scrollToStage(name);
}
function onCanvasScroll() {
  if (syncRaf) return;
  syncRaf = requestAnimationFrame(() => { syncRaf = 0; syncCodeScroll(); });
}
watch(() => store.code, () => { setTimeout(syncCodeScroll, 60); });

async function refreshDocs() {
  try { docList.value = (await api.listDocuments()).documents; } catch { /* 降级 */ }
}
onMounted(async () => {
  refreshDocs();
  try { jenkinsOk.value = (await api.health()).jenkins.reachable; } catch { jenkinsOk.value = false; }
  window.addEventListener('keydown', onKeydown);
  window.addEventListener('resize', onCanvasScroll);
  document.querySelector('.canvas-wrap')?.addEventListener('scroll', onCanvasScroll, { passive: true });
});
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown);
  window.removeEventListener('resize', onCanvasScroll);
  document.querySelector('.canvas-wrap')?.removeEventListener('scroll', onCanvasScroll);
  if (syncRaf) cancelAnimationFrame(syncRaf);
});

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    // Esc 关闭顺序（从上层到下层）：组件选择器 → 节点属性 → 流水线设置
    // 注意：ComponentPicker 不再自带监听，统一在此分发，避免多处监听重复关闭
    if (store.picker) closePicker();
    else if (store.selectedId) select(null);
    else if (store.pipelineSettingsOpen) closePipelineSettings();
  }
  if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); saveDocument(); }
}

function onLoadDoc(e: Event) {
  const id = (e.target as HTMLSelectElement).value;
  if (id) loadDocument(id);
}

// ---------- 主题切换 ----------
const themeOpen = ref(false);
function toggleThemeMenu() { themeOpen.value = !themeOpen.value; }
function applyTheme(key: string) { setTheme(key); themeOpen.value = false; }
function onDocClickForTheme(e: MouseEvent) {
  const el = e.target as HTMLElement;
  if (themeOpen.value && !el.closest('.theme-menu') && !el.closest('.theme-btn')) themeOpen.value = false;
}
onMounted(() => document.addEventListener('click', onDocClickForTheme));
onBeforeUnmount(() => document.removeEventListener('click', onDocClickForTheme));

// ---------- 流水线设置：点击非设置区域自动隐藏 ----------
// 例外（不关闭）：设置抽屉内部 / 画布空白（打开或保持）/ 顶栏开关按钮
// 画布内其他点击（节点、步骤按钮等）→ 走抑制逻辑（隐藏，取消选中或关闭选择器后恢复）
// 画布外其他窗口（代码面板、顶栏其他按钮、状态栏、属性抽屉）→ 直接关闭
function onDocClickForSettings(e: MouseEvent) {
  if (!store.pipelineSettingsOpen) return;
  const el = e.target as HTMLElement;
  if (el.closest('.drawer.left')) return;
  if (el.classList.contains('canvas-root')) return;
  if (el.closest('.ps-btn')) return;
  if (el.closest('.canvas-wrap')) return;
  closePipelineSettings();
}
onMounted(() => document.addEventListener('click', onDocClickForSettings));
onBeforeUnmount(() => document.removeEventListener('click', onDocClickForSettings));

// ---------- 状态栏统计 ----------
const stats = computed(() => {
  let stages = 0; let steps = 0;
  const countSteps = (items: IRStepNode[]) => {
    steps += items.length;
    for (const s of items) if (s.kind === 'block-step') countSteps(s.body);
  };
  const walk = (list: IRStage[]) => {
    for (const st of list) {
      stages++;
      if (st.body.kind === 'steps') countSteps(st.body.items);
      if (st.body.kind === 'parallel') walk(st.body.branches);
      if (st.body.kind === 'stages') walk(st.body.stages);
      if (st.body.kind === 'matrix') walk(st.body.stages);
      for (const p of st.post ?? []) countSteps(p.steps.items);
    }
  };
  walk(store.doc.pipeline.stages);
  return { stages, steps };
});

/** 脚本面板是否折叠为细条（固定驻留，仅由面板头部折叠按钮控制） */
const codeCollapsed = computed(() => store.codeVisible && !store.codeExpanded);

/** 流水线设置抽屉是否被其他窗口（节点属性 / 组件选择器）暂时压制隐藏 */
const settingsSuppressed = computed(() => store.selectedId !== null || store.picker !== null);
/** 流水线设置抽屉是否实际显示 */
const settingsVisible = computed(() => store.pipelineSettingsOpen && !settingsSuppressed.value);
</script>

<template>
  <div class="app-shell">
    <!-- 顶部导航 -->
    <header class="topbar">
      <div class="brand">
        <img class="brand-logo" src="/logo.png" alt="PipeDraw" />
        <div class="brand-text">
          <span class="brand-name">PipeDraw</span>
          <span class="brand-sub">{{ t('Jenkins Pipeline 可视化编排') }}</span>
        </div>
      </div>

      <div class="doc-area">
        <input v-model="store.docName" class="doc-name" :placeholder="t('流水线名称')" @change="store.dirty = true" />
        <span v-if="store.dirty" class="dot-dirty" :title="t('未保存')">●</span>
        <span v-else-if="store.revision" class="chip">v{{ store.revision }}</span>
        <button class="tbtn ps-btn" :title="t('流水线设置（也可点击画布空白处打开）')" :class="{ active: store.pipelineSettingsOpen }" @click="openPipelineSettings">
          <UiIcon name="sliders" :size="13" />{{ t('流水线') }}
        </button>
      </div>

      <div class="top-actions">
        <select class="doc-select" @change="onLoadDoc($event)">
          <option value="">{{ t('打开已有文档…') }}</option>
          <option v-for="d in docList" :key="d.id" :value="d.id">{{ d.name }} (v{{ d.revision }})</option>
        </select>
        <button class="tbtn" @click="newDocument(); refreshDocs()"><UiIcon name="plus" :size="13" />{{ t('新建') }}</button>
        <button class="tbtn" @click="validateCode"><UiIcon name="measure" :size="13" />{{ t('校验') }}</button>
        <button class="tbtn primary" @click="saveDocument()"><UiIcon name="save" :size="13" />{{ t('保存') }}</button>

        <!-- 语言切换 -->
        <button
          class="tbtn lang-btn"
          :title="i18n.lang === 'zh' ? t('切换到英文') : 'Switch to Chinese'"
          @click="toggleLang"
        >
          <UiIcon name="globe" :size="13" />{{ i18n.lang === 'zh' ? 'EN' : '中文' }}
        </button>

        <!-- 主题色切换 -->
        <div class="theme-menu-wrap">
          <button class="tbtn theme-btn" :class="{ active: themeOpen }" :title="t('主题色')" @click="toggleThemeMenu">
            <UiIcon name="palette" :size="13" :style="{ color: store.theme === 'default' ? '' : 'var(--primary)' }" />
          </button>
          <transition name="picker">
            <div v-if="themeOpen" class="theme-menu">
              <div class="theme-menu-title">{{ t('主题色') }}</div>
              <button
                v-for="th in THEMES" :key="th.key" class="theme-opt" :class="{ active: store.theme === th.key }"
                @click="applyTheme(th.key)"
              >
                <span class="swatch" :style="{ background: th.color }" />
                <span class="t-body">
                  <span class="t-name">{{ t(th.name) }}</span>
                  <span class="t-ref">{{ th.ref }}</span>
                </span>
                <span v-if="store.theme === th.key" class="t-check"><UiIcon name="check" :size="13" /></span>
              </button>
            </div>
          </transition>
        </div>
      </div>
    </header>

    <!-- 工作台：无侧栏，主区按视角动态布局（组件经"+"选择器添加） -->
    <div class="workbench">
      <div class="main-zone" :class="[`pz-${store.perspective}`, { 'code-collapsed': codeCollapsed, 'with-settings': settingsVisible }]">
        <main class="canvas-wrap" @scroll.passive="onCanvasScroll">
          <CanvasTree />
        </main>
        <CodePanel ref="codePanelRef" v-show="store.codeVisible" class="code-dock" :class="{ collapsed: codeCollapsed }" />
      </div>

      <!-- 属性抽屉（选中节点时滑出） -->
      <transition name="drawer">
        <aside v-if="store.selectedId" class="drawer">
          <div class="drawer-head">
            <UiIcon name="sliders" :size="14" style="color:var(--primary)" />
            <span class="t">{{ t('节点属性') }}</span>
            <span v-if="store.perspective === 'script'" class="chip">{{ t('脚本模式只读') }}</span>
            <button class="drawer-close" :title="t('关闭（Esc）')" @click="select(null)"><UiIcon name="x" :size="15" /></button>
          </div>
          <PropertyPanel :inert="store.perspective === 'script'" />
        </aside>
      </transition>

      <!-- 流水线设置抽屉（左侧；节点属性/组件选择器打开时自动隐藏，关闭后恢复） -->
      <transition name="drawer">
        <aside v-if="settingsVisible" class="drawer left">
          <div class="drawer-head">
            <UiIcon name="sliders" :size="14" style="color:var(--primary)" />
            <span class="t">{{ t('流水线设置') }}</span>
            <button class="drawer-close" :title="t('关闭（Esc）')" @click="closePipelineSettings"><UiIcon name="x" :size="15" /></button>
          </div>
          <PipelineSettings />
        </aside>
      </transition>
    </div>

    <!-- 底部状态栏（VSCode 风格） -->
    <footer class="statusbar">
      <!-- 左侧：状态信息 -->
      <div class="sb-item" :title="store.dirty ? t('有未保存的修改') : t('已保存')">
        <UiIcon name="doc" :size="12" />
        <span v-if="store.dirty" class="sb-warn">{{ t('● 未保存') }}</span>
        <span v-else class="sb-ok">{{ t('✓ 已保存') }}<template v-if="store.revision"> · v{{ store.revision }}</template></span>
      </div>
      <div class="sb-item static" :title="t('阶段 / 步骤 / 组件统计')">
        {{ tf('{stages} 阶段 · {steps} 步骤 · {components} 组件', { stages: stats.stages, steps: stats.steps, components: store.components.length }) }}
      </div>
      <div class="sb-item static">
        Declarative
      </div>
      <span class="sb-spacer" />

      <!-- 右侧：Jenkinsfile 脚本面板开关（始终显示，点击打开 / 关闭） -->
      <div
        class="sb-item clickable" :class="{ active: store.codeVisible }"
        :title="store.codeVisible ? t('关闭 Jenkinsfile 脚本面板') : t('显示 Jenkinsfile 脚本面板')"
        @click="toggleCodeVisible"
      >
        <UiIcon name="code" :size="12" />
        Jenkinsfile
      </div>
      <span class="sb-sep" />
      <div
        class="sb-item static"
        :style="{ color: jenkinsOk === false ? 'var(--sb-warn-text)' : 'var(--sb-ok-text)' }"
        :title="jenkinsOk === false ? t('Jenkins Linter 不可达，校验降级为本地解析') : t('Jenkins Linter 校验可用')"
      >
        {{ jenkinsOk === false ? t('Linter 降级') : t('Jenkins 已连接') }}
      </div>
    </footer>

    <!-- 组件选择器（Dify 式弹出列表） -->
    <ComponentPicker />

    <div class="toasts">
      <div v-for="toast in store.toasts" :key="toast.at" class="toast" :class="toast.kind">{{ toast.text }}</div>
    </div>
  </div>
</template>
