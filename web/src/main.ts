import { createApp } from 'vue';
import App from './App.vue';
import './styles.css';
import { initStore } from './store';

createApp(App).mount('#app');
initStore().catch((e) => console.error('初始化失败', e));
