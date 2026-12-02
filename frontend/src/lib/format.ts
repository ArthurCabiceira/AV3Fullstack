export function formatNumber(value: number, maximumFractionDigits = 0): string {
  return new Intl.NumberFormat("pt-BR", { maximumFractionDigits }).format(value);
}

export function formatObservationValue(value: number, unit: string): string {
  const decimal = !Number.isInteger(value);
  const fractionDigits =
    unit === "%" || unit === "pessoas/domicílio" || unit === "razão"
      ? 2
      : decimal && Math.abs(value) < 10
        ? 3
        : decimal && Math.abs(value) < 1000
          ? 2
          : 0;
  const formatted = formatNumber(value, fractionDigits);
  if (unit === "%") return `${formatted}%`;
  return unit === "R$" ? `R$ ${formatted}` : `${formatted} ${unit}`;
}

export const classificationLabels: Record<string, string> = {
  observed: "Observado",
  derived: "Derivado",
  proxy: "Proxy",
};

export const scaleLabels: Record<string, string> = {
  neighborhood: "Bairro",
  municipality: "Município",
  state: "Estado",
};

export const availabilityLabels: Record<string, string> = {
  available: "Disponível",
  pending: "Pendente",
  unavailable: "Indisponível",
};
