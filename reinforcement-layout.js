(function attachReinforcementLayout(root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ReinforcementLayout = api;
})(globalThis, function createReinforcementLayout() {
  function centerlineLength(span, cover, diameter) {
    if (![span, cover, diameter].every(Number.isFinite) || span < 0 || cover < 0 || diameter < 0) {
      throw new RangeError('Bar span, cover, and diameter must be finite non-negative values');
    }
    return Math.max(0, span - 2 * cover - diameter);
  }

  function meshPositions(span, cover, diameter, maximumSpacing) {
    if (![span, cover, diameter, maximumSpacing].every(Number.isFinite) ||
      span < 0 || cover < 0 || diameter < 0 || maximumSpacing <= 0) {
      throw new RangeError('Mesh span, cover, diameter, and spacing must be finite and valid');
    }
    if (diameter === 0) return [];

    const available = span - 2 * cover - diameter;
    if (available <= 0) return [];

    const intervals = Math.ceil(available / maximumSpacing);
    const actualSpacing = available / intervals;
    return Array.from({ length: intervals + 1 }, (_, index) => -available / 2 + index * actualSpacing);
  }

  function helicalLayout(height, cover, columnDiameter, barDiameter, maximumPitch, segmentsPerTurn = 24) {
    if (![height, cover, columnDiameter, barDiameter, maximumPitch, segmentsPerTurn].every(Number.isFinite) ||
      height < 0 || cover < 0 || columnDiameter < 0 || barDiameter < 0 ||
      maximumPitch <= 0 || !Number.isInteger(segmentsPerTurn) || segmentsPerTurn < 3) {
      throw new RangeError('Helix dimensions, pitch, and segment count must be finite and valid');
    }

    const axialSpan = height - 2 * cover - barDiameter;
    const centerlineDiameter = columnDiameter - 2 * cover - barDiameter;
    if (axialSpan <= 0 || centerlineDiameter <= 0) return null;

    const turns = Math.ceil(axialSpan / maximumPitch);
    const pitch = axialSpan / turns;
    const steps = turns * segmentsPerTurn;
    const radius = centerlineDiameter / 2;
    const points = Array.from({ length: steps + 1 }, (_, index) => {
      const angle = 2 * Math.PI * turns * index / steps;
      return [
        radius * Math.cos(angle),
        radius * Math.sin(angle),
        -axialSpan / 2 + axialSpan * index / steps
      ];
    });

    return {
      axialSpan,
      centerlineDiameter,
      turns,
      pitch,
      length: turns * Math.hypot(Math.PI * centerlineDiameter, pitch),
      points
    };
  }

  return { centerlineLength, meshPositions, helicalLayout };
});
