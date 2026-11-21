// MicroPython's raw REPL, the same protocol Viper IDE, Thonny and mpremote use to run code and
// write files on a board. It only needs something that can send bytes and a way to hand it the
// text that comes back, so it runs over Web Serial in the app and over a fake board in tests.

export type Transport = {write(data: Uint8Array): Promise<void>};

export class ReplError extends Error {}

const BANNER = 'raw REPL; CTRL-B to exit\r\n>';
const CHUNK = 256; // bytes per write: small enough for the ESP32's UART buffer
const enc = new TextEncoder();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class RawRepl {
  private buf = '';
  /** characters received since enter() started: none at all means the chip isn't talking */
  private heard = 0;
  private wake: (() => void)[] = [];
  /** true while a command owns the conversation; otherwise text goes to `onText` (program output) */
  busy = false;
  onText?: (text: string) => void;

  constructor(private t: Transport) {}

  /** text received from the board */
  feed(text: string) {
    if (!this.busy) {
      this.onText?.(text);
      return;
    }
    this.buf += text;
    this.heard += text.length;
    this.wake.splice(0).forEach((f) => f());
  }

  private async send(data: string | Uint8Array) {
    const bytes = typeof data === 'string' ? enc.encode(data) : data;
    for (let i = 0; i < bytes.length; i += CHUNK) {
      await this.t.write(bytes.subarray(i, i + CHUNK));
      if (bytes.length > CHUNK) await sleep(8);
    }
  }

  /** wait for `token`; returns (and drops) everything before it */
  private async until(token: string, ms = 6000, onPart?: (s: string) => void): Promise<string> {
    const end = Date.now() + ms;
    let shown = 0;
    for (;;) {
      const i = this.buf.indexOf(token);
      if (onPart) {
        const upto = i >= 0 ? i : Math.max(0, this.buf.length - token.length);
        if (upto > shown) onPart(this.buf.slice(shown, upto));
        shown = Math.max(shown, upto);
      }
      if (i >= 0) {
        const before = this.buf.slice(0, i);
        this.buf = this.buf.slice(i + token.length);
        return before;
      }
      if (Date.now() > end) throw new ReplError('The board stopped answering. Press its EN button and try again.');
      await new Promise<void>((r) => {
        const t = setTimeout(r, 40);
        this.wake.push(() => {
          clearTimeout(t);
          r();
        });
      });
    }
  }

  /** stop whatever is running and switch to raw mode. Opening the port resets an ESP32, and a
   *  board may be busy booting or running main.py: interrupt, wait for the prompt, ask for raw
   *  mode, and try again a few times before giving up */
  async enter() {
    this.busy = true;
    this.heard = 0;
    for (let attempt = 0; attempt < 4; attempt++) {
      this.buf = '';
      await this.send('\r\x03\x03');
      await this.until('>>>', 1500).catch(() => {});
      await sleep(50);
      this.buf = '';
      await this.send('\r\x01');
      try {
        await this.until(BANNER, 1500);
        return;
      } catch {
        /* still booting, or the program ignored Ctrl-C: once more */
      }
    }
    this.busy = false;
    if (!this.heard)
      throw new ReplError(
        'The board isn’t answering at all. Check the ESP32’s red power light is on, press its EN button, and try another USB cable or port (some cables only charge).',
      );
    throw new ReplError('The board answered, but not as MicroPython. It may be running Arduino code: it needs MicroPython on it first.');
  }

  /** run `code` and return what it printed; Python errors become a ReplError with the traceback.
   *  The board answers "OK", the output, an end mark, any error, another end mark, then ">" */
  async exec(code: string, timeout = 8000) {
    await this.send(code);
    await this.send('\x04');
    await this.until('OK', 3000);
    const out = await this.until('\x04', timeout);
    const err = await this.until('\x04', 2000);
    await this.until('>', 2000);
    if (err.trim()) throw new ReplError(err.trim());
    return out;
  }

  /** run code and pass its output on as it arrives (for programs that keep printing) */
  async run(code: string, onOut: (s: string) => void) {
    await this.send(code);
    await this.send('\x04');
    await this.until('OK', 3000);
    await this.until('\x04', 24 * 3600 * 1000, onOut);
    const err = await this.until('\x04', 2000);
    await this.until('>', 2000);
    if (err.trim()) throw new ReplError(err.trim());
  }

  /** write a file on the board, in base64 pieces so any bytes survive the trip */
  async writeFile(path: string, text: string, onProgress?: (done: number) => void) {
    const bytes = enc.encode(text);
    await this.exec(`import binascii\n_f=open(${JSON.stringify(path)},'wb')\n_w=_f.write`);
    const step = 384;
    for (let i = 0; i < bytes.length; i += step) {
      const b64 = btoa(String.fromCharCode(...bytes.subarray(i, i + step)));
      await this.exec(`_w(binascii.a2b_base64('${b64}'))`);
      onProgress?.(Math.min(1, (i + step) / bytes.length));
    }
    await this.exec('_f.close()\ndel _f,_w');
    onProgress?.(1);
  }

  /** back to the normal REPL */
  async leave() {
    await this.send('\x02');
    await sleep(60);
    this.busy = false;
  }

  /** soft reset from the normal REPL: the board restarts and runs main.py */
  async reboot() {
    await this.send('\x04');
  }

  /** Ctrl-C: stop the running program */
  async interrupt() {
    await this.send('\x03');
  }
}
