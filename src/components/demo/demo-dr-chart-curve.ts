/**
 * Curva suave e monótona (Fritsch–Carlson, a mesma ideia do curveMonotoneX do d3) por pontos com x crescente.
 * Não passa dos valores vizinhos, então áreas empilhadas continuam encaixadas e a linha não inventa picos.
 */
type Point = [number, number];

function tangents(points: Point[]) {
  const n = points.length;
  const dx = points.slice(1).map(([x], index) => x - points[index][0]);
  const slope = points.slice(1).map(([, y], index) => (dx[index] ? (y - points[index][1]) / dx[index] : 0));
  return points.map((_, index) => {
    if (index === 0) return slope[0] ?? 0;
    if (index === n - 1) return slope[n - 2] ?? 0;
    const [a, b] = [slope[index - 1], slope[index]];
    if (a * b <= 0) return 0;
    const [h0, h1] = [dx[index - 1], dx[index]];
    return (3 * (h0 + h1)) / ((2 * h1 + h0) / a + (h1 + 2 * h0) / b);
  });
}

const f = (value: number) => value.toFixed(1);

/** Comandos de caminho da curva. `start` "M" abre o caminho; "L" emenda num caminho já aberto. `reverse` percorre de trás para frente. */
export function demoDrCurve(points: Point[], { start = "M", reverse = false }: { start?: "M" | "L"; reverse?: boolean } = {}) {
  if (!points.length) return "";
  const t = tangents(points);
  const order = reverse ? [...points.keys()].reverse() : [...points.keys()];
  let d = `${start}${f(points[order[0]][0])} ${f(points[order[0]][1])}`;
  for (let step = 1; step < order.length; step += 1) {
    const [from, to] = [order[step - 1], order[step]];
    const [i, j] = from < to ? [from, to] : [to, from];
    const h = (points[j][0] - points[i][0]) / 3;
    const c1: Point = [points[i][0] + h, points[i][1] + t[i] * h];
    const c2: Point = [points[j][0] - h, points[j][1] - t[j] * h];
    const [a, b] = from < to ? [c1, c2] : [c2, c1];
    d += ` C${f(a[0])} ${f(a[1])} ${f(b[0])} ${f(b[1])} ${f(points[to][0])} ${f(points[to][1])}`;
  }
  return d;
}
