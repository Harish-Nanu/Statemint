import { render } from 'preact';
import '@fontsource-variable/inter';
import '@fontsource-variable/newsreader/opsz.css';
import '@fontsource-variable/newsreader/opsz-italic.css';
import '@fontsource-variable/jetbrains-mono';
import { App } from './App';
import { startSync } from './sync/service';
import './state/back';
import './state/fit';
import './state/theme';
import './styles.css';

const root = document.getElementById('app');
if (!root) throw new Error('Missing #app element');
render(<App />, root);
void startSync();
