import {useProjects, type EditorFile} from '@nexus-tools/projects/use-projects';
import {useEffect, useRef, type RefObject} from 'react';

import {stop} from './sim/engine';
import {actions, BLANK, circuitFile, isStartCircuit, isStartCode, setInProject, useStore} from './store';

import type {CodeEditorHandle} from '@nexus-tools/design-system/components/code-editor';

/** A project here is one circuit and its Python files. */
export function useLabProjects(editorRef: RefObject<CodeEditorHandle | null>) {
  const circuit = useRef({key: 'circuit', name: 'circuit'});

  const loadCircuit = (file?: {id: string; name: string; content: unknown}) => {
    if (!actions.loadCircuit(file?.content ?? null)) return false;
    circuit.current = file ? {key: file.id, name: file.name} : {key: `circuit-${Date.now()}`, name: 'circuit'};
    return true;
  };

  const projects = useProjects({
    app: 'obo-lab',
    ready: true,
    getFiles: (): EditorFile[] => {
      const content = circuitFile();
      return [
        {...circuit.current, type: 'circuit', content, untouched: isStartCircuit(content)},
        ...(editorRef.current?.getFiles() ?? []).map((file) => ({...file, type: 'python' as const, untouched: isStartCode(file.content)})),
      ];
    },
    loadFiles: (files, show) => {
      stop(true);
      if (!loadCircuit(files?.find((file) => file.type === 'circuit'))) return false;
      const python = (files ?? []).filter((file) => file.type === 'python');
      if (!python.length) editorRef.current?.setFiles([{id: `main-${Date.now()}`, name: 'main.py', content: BLANK}]);
      else editorRef.current?.setFiles(python.map((file) => ({...file, content: String(file.content)})), show);
      useStore.setState({projectName: 'My project', console: []});
      return true;
    },
    tabs: {
      show: (key) => key !== circuit.current.key && editorRef.current?.showFile(key),
      rename: (key, name) => {
        if (key === circuit.current.key) circuit.current.name = name;
        else editorRef.current?.renameFile(key, name);
      },
      remove: (key) => {
        if (key === circuit.current.key) loadCircuit();
        else editorRef.current?.removeFile(key);
      },
    },
  });

  const {changed, openId} = projects;
  useEffect(
    () => useStore.subscribe((s, p) => (s.parts !== p.parts || s.wires !== p.wires || s.boards !== p.boards || s.battery !== p.battery) && changed()),
    [changed],
  );
  useEffect(() => setInProject(openId !== null), [openId]);

  return projects;
}
