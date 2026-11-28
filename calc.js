'use strict';
/* Excel-like cell evaluator: "=12*53-3%", "500*(1-3%)", "1,250.5", Arabic digits/operators.
   Safe recursive-descent parser (no eval). % means /100 like Excel. */
(function (g) {
  function normalize(s) {
    s = String(s == null ? '' : s).trim();
    s = s.replace(/[٠-٩]/g, d => '0123456789'['٠١٢٣٤٥٦٧٨٩'.indexOf(d)])
         .replace(/[۰-۹]/g, d => '0123456789'['۰۱۲۳۴۵۶۷۸۹'.indexOf(d)])
         .replace(/[×xX]/g, '*').replace(/[÷]/g, '/').replace(/[−–—]/g, '-')
         .replace(/٫/g, '.').replace(/٪/g, '%').replace(/\s+/g, '');
    if (s[0] === '=') s = s.slice(1);
    // thousands separators: "1,250.5" -> 1250.5 ; lone comma decimal "12,5" -> 12.5
    s = s.replace(/(\d),(?=\d{3}(\D|$))/g, '$1').replace(/,/g, '.').replace(/،/g, '.');
    return s;
  }
  function evaluate(src) {
    const s = normalize(src);
    if (s === '') return { ok: true, value: null, empty: true };
    let i = 0;
    const peek = () => s[i];
    function num() {
      const m = /^(\d+\.?\d*|\.\d+)/.exec(s.slice(i));
      if (!m) throw new Error('رقم غير صحيح');
      i += m[0].length; return parseFloat(m[0]);
    }
    function primary() {
      if (peek() === '(') { i++; const v = expr(); if (peek() !== ')') throw new Error('قوس ناقص'); i++; return v; }
      return num();
    }
    function postfix() { let v = primary(); while (peek() === '%') { i++; v = v / 100; } return v; }
    function unary() { if (peek() === '-') { i++; return -unary(); } if (peek() === '+') { i++; return unary(); } return postfix(); }
    function power() { let v = unary(); while (peek() === '^') { i++; v = Math.pow(v, unary()); } return v; }
    function term() {
      let v = power();
      while (peek() === '*' || peek() === '/') {
        const op = s[i++]; const r = power();
        if (op === '/' && r === 0) throw new Error('قسمة على صفر');
        v = op === '*' ? v * r : v / r;
      }
      return v;
    }
    function expr() {
      let v = term();
      while (peek() === '+' || peek() === '-') { const op = s[i++]; const r = term(); v = op === '+' ? v + r : v - r; }
      return v;
    }
    try {
      const v = expr();
      if (i !== s.length) throw new Error('رمز غير مفهوم: ' + s.slice(i));
      if (!isFinite(v)) throw new Error('نتيجة غير صالحة');
      return { ok: true, value: Math.round(v * 1e9) / 1e9, formula: /[-+*/%()^]/.test(s.replace(/^-/, '')) };
    } catch (e) { return { ok: false, error: e.message }; }
  }
  g.Calc = { evaluate, normalize };
})(window);
