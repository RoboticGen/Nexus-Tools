import {describe, expect, it} from 'vitest';
import {librariesFor} from './libraries';
import {RawRepl, ReplError} from './repl';

/** a pretend ESP32 running MicroPython: just enough of the raw REPL to check our side of it */
function fakeBoard({micropython = true, has = [] as string[]} = {}) {
  const files = new Map<string, string>();
  const dec = new TextDecoder();
  let raw = false;
  let code = '';
  let open: {name: string; data: number[]} | null = null;
  const log: string[] = [];
  const repl = new RawRepl({
    async write(bytes) {
      for (const ch of dec.decode(bytes)) {
        if (!micropython) continue;
        if (ch === '\x01') {
          raw = true;
          code = '';
          setTimeout(() => repl.feed('raw REPL; CTRL-B to exit\r\n>'), 1);
        } else if (ch === '\x02') raw = false;
        else if (ch === '\x03') code = '';
        else if (ch === '\x04') {
          if (!raw) {
            log.push('reboot');
            continue;
          }
          const src = code;
          code = '';
          let out = '';
          let err = '';
          const imp = /import (\w+)/.exec(src);
          if (src.includes('except ImportError')) out = has.includes(imp![1]) || files.has(`${imp![1]}.py`) ? '1\r\n' : '0\r\n';
          else if (src.includes("open(")) open = {name: JSON.parse(/open\((".*?")/.exec(src)![1]), data: []};
          else if (src.startsWith('_w(')) open!.data.push(...atob(/'(.*)'/.exec(src)![1]).split('').map((c) => c.charCodeAt(0)));
          else if (src.startsWith('_f.close')) files.set(open!.name, new TextDecoder().decode(new Uint8Array(open!.data)));
          else if (src.includes('raise')) err = 'Traceback (most recent call last):\r\nValueError: nope\r\n';
          else out = 'hi\r\n';
          setTimeout(() => repl.feed(`OK${out}\x04${err}\x04>`), 1);
        } else if (raw) code += ch;
      }
    },
  });
  return {repl, files, log};
}

describe('raw REPL', () => {
  it('runs code and returns what it printed', async () => {
    const {repl} = fakeBoard();
    await repl.enter();
    expect(await repl.exec("print('hi')")).toBe('hi\r\n');
  });

  it('turns Python errors into a ReplError with the traceback', async () => {
    const {repl} = fakeBoard();
    await repl.enter();
    await expect(repl.exec("raise ValueError('nope')")).rejects.toThrow(/ValueError: nope/);
  });

  it('writes files byte for byte, including non-ASCII text', async () => {
    const {repl, files} = fakeBoard();
    await repl.enter();
    const text = "print('héllo 👋')\n" + 'x = 1\n'.repeat(300);
    const steps: number[] = [];
    await repl.writeFile('main.py', text, (d) => steps.push(d));
    expect(files.get('main.py')).toBe(text);
    expect(steps.at(-1)).toBe(1);
  });

  it('says when the board is silent, and when it answers but isn’t MicroPython', async () => {
    const {repl} = fakeBoard({micropython: false});
    await expect(repl.enter()).rejects.toThrow(/isn’t answering at all/);
    const arduino = new RawRepl({write: async () => void setTimeout(() => arduino.feed('Hello from Arduino\r\n'), 1)});
    await expect(arduino.enter()).rejects.toThrow(/not as MicroPython/);
  }, 30000);

  it('passes program output on when no command is running', () => {
    const {repl} = fakeBoard();
    const seen: string[] = [];
    repl.onText = (t) => seen.push(t);
    repl.feed('Movement!\r\n');
    expect(seen).toEqual(['Movement!\r\n']);
  });
});

describe('libraries', () => {
  it('finds the bundled libraries a program imports', () => {
    expect(librariesFor('import ssd1306\nfrom machine import Pin').map((l) => l.module)).toEqual(['ssd1306']);
    expect(librariesFor('from machine import Pin, SoftI2C\nimport time')).toEqual([]);
    expect(librariesFor('import time, ssd1306').map((l) => l.file)).toEqual(['ssd1306.py']);
  });
});
