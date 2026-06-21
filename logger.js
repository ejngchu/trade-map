const fs = require('fs');
const path = require('path');

const LOG_DIR = path.join(__dirname, 'logs');
if (!fs.existsSync(LOG_DIR)) fs.mkdirSync(LOG_DIR, { recursive: true });

const LEVELS = {
  DEBUG: { value: 0, color: '\x1b[36m', label: 'DEBUG' },
  INFO:  { value: 1, color: '\x1b[32m', label: 'INFO'  },
  WARN:  { value: 2, color: '\x1b[33m', label: 'WARN'  },
  ERROR: { value: 3, color: '\x1b[31m', label: 'ERROR' },
};

const CURRENT_LEVEL = process.env.LOG_LEVEL
  ? (LEVELS[process.env.LOG_LEVEL.toUpperCase()]?.value ?? 1)
  : 1;

const RESET = '\x1b[0m';
const COLOR_GRAY = '\x1b[90m';

function pad2(n) { return n.toString().padStart(2, '0'); }

function fmtTime(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} `
       + `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

function fmtDateKey(d) {
  return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}`;
}

let _currentDateKey = fmtDateKey(new Date());
let _combinedStream = fs.createWriteStream(
  path.join(LOG_DIR, `app-${_currentDateKey}.log`),
  { flags: 'a' }
);
let _errorStream = fs.createWriteStream(
  path.join(LOG_DIR, `error-${_currentDateKey}.log`),
  { flags: 'a' }
);

function maybeRotate() {
  const key = fmtDateKey(new Date());
  if (key !== _currentDateKey) {
    _combinedStream.end();
    _errorStream.end();
    _currentDateKey = key;
    _combinedStream = fs.createWriteStream(
      path.join(LOG_DIR, `app-${key}.log`), { flags: 'a' }
    );
    _errorStream = fs.createWriteStream(
      path.join(LOG_DIR, `error-${key}.log`), { flags: 'a' }
    );
    // 清理超过 7 天的日志文件
    try {
      const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
      for (const f of fs.readdirSync(LOG_DIR)) {
        const m = f.match(/^(\w+)-(\d{8})\.log$/);
        if (m) {
          const y = parseInt(m[2].substring(0, 4), 10);
          const mo = parseInt(m[2].substring(4, 6), 10) - 1;
          const da = parseInt(m[2].substring(6, 8), 10);
          const t = new Date(y, mo, da).getTime();
          if (t < cutoff) {
            try { fs.unlinkSync(path.join(LOG_DIR, f)); } catch (e) { /* noop */ }
          }
        }
      }
    } catch (e) { /* noop */ }
  }
}

function stringifyArgs(args) {
  return args.map(a => {
    if (a instanceof Error) {
      return `${a.message}\n${a.stack || ''}`;
    }
    if (typeof a === 'object' && a !== null) {
      try { return JSON.stringify(a); } catch (e) { return String(a); }
    }
    return String(a);
  }).join(' ');
}

function write(level, tag, args) {
  if (level.value < CURRENT_LEVEL) return;
  maybeRotate();

  const ts = fmtTime(new Date());
  const msg = stringifyArgs(args);
  const line = `[${ts}] [${level.label}] [${tag}] ${msg}\n`;

  // Console
  const consoleLine = `${COLOR_GRAY}[${ts}]${RESET} ${level.color}[${level.label}]${RESET} ${COLOR_GRAY}[${tag}]${RESET} ${msg}`;
  const raw = consoleLine + '\n';
  if (level.value >= LEVELS.WARN.value) {
    process.stderr.write(raw);
  } else {
    process.stdout.write(raw);
  }

  // Files
  try {
    _combinedStream.write(line);
    if (level.value >= LEVELS.WARN.value) _errorStream.write(line);
  } catch (e) {
    // 写入失败降级到 stderr 纯文本
    process.stderr.write(`[LOGGER FAIL] ${line}`);
  }
}

function createLogger(tag) {
  return {
    debug: (...args) => write(LEVELS.DEBUG, tag, args),
    info:  (...args) => write(LEVELS.INFO,  tag, args),
    warn:  (...args) => write(LEVELS.WARN,  tag, args),
    error: (...args) => write(LEVELS.ERROR, tag, args),
    child: (subTag) => createLogger(`${tag}:${subTag}`),
  };
}

module.exports = {
  getLogger: createLogger,
  LEVELS,
};
