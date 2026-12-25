// Share a project as a link: the circuit and code are compressed into the URL fragment, so
// nothing is uploaded anywhere. Opening the link loads the project.

import type {Breadboard} from './circuit/boards';
import type {Part} from './circuit/parts';
import type {Wire} from './circuit/solve';
import {stop} from './sim/engine';
import {actions, toast, useStore} from './store';

type Project = {projectName: string; parts: Part[]; wires: Wire[]; boards?: Breadboard[]; battery?: unknown; code: string};

const toB64 = (buf: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function pipe(data: Uint8Array, stream: CompressionStream | DecompressionStream) {
  return new Response(new Blob([data as BlobPart]).stream().pipeThrough(stream)).arrayBuffer();
}

export async function shareLink() {
  const {projectName, parts, wires, boards, battery, code} = useStore.getState();
  const json = new TextEncoder().encode(JSON.stringify({projectName, parts, wires, boards, battery, code}));
  const packed = toB64(await pipe(json, new CompressionStream('deflate-raw')));
  const url = `${location.origin}${location.pathname}#p=${packed}`;
  try {
    await navigator.clipboard.writeText(url);
    toast('Link copied! Paste it to share your project.');
  } catch {
    window.prompt('Copy this link to share your project:', url);
  }
}

export async function openSharedLink() {
  const m = /^#p=([\w-]+)$/.exec(location.hash);
  if (!m) return;
  try {
    const json = new TextDecoder().decode(await pipe(fromB64(m[1]), new DecompressionStream('deflate-raw')));
    const p = JSON.parse(json) as Project;
    if (!Array.isArray(p.parts) || !Array.isArray(p.wires) || typeof p.code !== 'string') throw new Error('bad link');
    stop(true);
    actions.loadProject(p);
    toast(`Opened “${p.projectName}” from a link`);
  } catch {
    toast('That link doesn’t contain a project');
  }
  history.replaceState(null, '', location.pathname);
}
