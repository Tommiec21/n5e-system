/** Adversary AI: the average of a damage or healing formula ("2 * (1d6 + 3)"). Pure; unknown terms count 0. */
export function averageFormula(formula) {
  const tokens = String(formula ?? "").match(/\d*d\d+|\d+(?:\.\d+)?|[()+\-*/]/gi) ?? [];
  let i = 0;
  const factor = () => {
    const t = tokens[i++];
    if ( t === "(" ) { const v = sum(); i++; return v; }
    if ( t === "-" ) return -factor();
    if ( t === "+" ) return factor();
    if ( /d/i.test(t ?? "") ) { const [n, faces] = t.toLowerCase().split("d"); return (Number(n) || 1) * (Number(faces) + 1) / 2; }
    return Number(t) || 0;
  };
  const product = () => {
    let v = factor();
    while ( tokens[i] === "*" || tokens[i] === "/" ) v = tokens[i++] === "*" ? v * factor() : v / (factor() || 1);
    return v;
  };
  const sum = () => {
    let v = product();
    while ( tokens[i] === "+" || tokens[i] === "-" ) v = tokens[i++] === "+" ? v + product() : v - product();
    return v;
  };
  return tokens.length ? sum() : 0;
}
