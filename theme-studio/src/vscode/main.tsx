import { connectVsCodeHost, type VsCodeApi } from './host';
import './webview.css';

// Provided by VS Code inside every webview; can only be called once.
declare function acquireVsCodeApi(): VsCodeApi;

await connectVsCodeHost(acquireVsCodeApi());
await import('../main.tsx');
