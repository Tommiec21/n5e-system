/**
 * Adversary AI: a small decision tree (pure). Nodes return a result or null.
 *   selector   the first child that returns a result wins
 *   when       runs its child only if the test passes
 *   leaf       a result
 * Every visited test is recorded in ctx.trace so the GM can see why.
 */
export const selector = (...children) => ctx => {
  for ( const child of children ) {
    const result = child(ctx);
    if ( result ) return result;
  }
  return null;
};

export const when = (label, test, child) => ctx => {
  const passed = !!test(ctx);
  ctx.trace.push({ label, passed });
  return passed ? child(ctx) : null;
};

export const leaf = result => () => ({ ...result });

export function runTree(tree, ctx) {
  ctx.trace = [];
  return { result: tree(ctx), trace: ctx.trace };
}
