(function (root) {
  const MEMBER_FIELDS = {
    beam: ['b', 'D', 'D2', 'L', 'c', 'botN', 'botD', 'topN', 'topD', 'stD', 's1', 's2'],
    col: ['b', 'D', 'H', 'shape', 'c', 'vN', 'vD', 'stD', 's'],
    slab: ['L', 'B', 'T', 'c', 'bxD', 'bxS', 'byD', 'byS', 'txD', 'txS', 'tyD', 'tyS'],
    foot: ['L', 'B', 'T', 'c', 'bxD', 'bxS', 'byD', 'byS', 'txD', 'txS', 'tyD', 'tyS'],
    wall: ['L', 'H', 't', 'B', 'T', 'Lt', 'c', 'v1D', 'v1S', 'v2D', 'v2S', 'hD', 'hS', 'btD', 'btS', 'blD', 'blS']
  };
  const FIELD_IDS = [...new Set(Object.values(MEMBER_FIELDS).flat())];
  const BAR_DIAMETERS = [6, 8, 10, 12, 16, 20, 25, 28, 32, 36, 40];
  const RANGES = {
    b: [100, 2000], D: [100, 4000], D2: [0, 4000], L: [300, 30000],
    H: [300, 15000], B: [300, 12000], T: [100, 3000], t: [100, 1000],
    Lt: [0, 5000], c: [10, 100], botN: [0, 30], topN: [0, 30],
    vN: [0, 60], s1: [50, 300], s2: [50, 450], s: [50, 300],
    bxS: [50, 450], byS: [50, 450], txS: [50, 450], tyS: [50, 450],
    v1S: [50, 450], v2S: [50, 450], hS: [50, 450], btS: [50, 450],
    blS: [50, 450]
  };
  const MEMBER_ENUM = ['beam', 'col', 'slab', 'foot', 'wall'];
  const FIELD_ENUMS = { shape: [0, 1] };
  const SUPPORT_ENUM = ['simply_supported', 'cantilever', 'continuous'];
  const WORDS = new Set((
    'beam beams girder column columns col pillar slab slabs footing footings foundation wall walls retaining ' +
    'simply supported cantilever continuous span length long width wide depth deep height high tall thick thickness ' +
    'cover clear concrete grade steel fe rebar bar bars reinforcement main primary secondary distribution bottom top ' +
    'upper lower vertical horizontal earth face front base toe stem tie ties link links stirrup stirrups spacing space ' +
    'at and by x of is the with dia diameter mm millimeter millimeters cm centimeter centimeters m meter meters ' +
    'ft feet foot in inch inches nos no bars count both directions parallel to support zone mid zone tapered ' +
    'mild exposure t ø d'
  ).split(/\s+/));
  const NUMBER = '\\d+(?:\\.\\d+)?';
  const UNIT = "(?:(?:mm|m\\s*m|millimeters?|cm|centimeters?|meters?|m|feet|foot|ft|inches?|inch|in|[\"″′'])(?=\\s|$|[,;]))?";

  function emptyParsed() {
    return {
      member: null,
      support: null,
      fields: Object.fromEntries(FIELD_IDS.map((key) => [key, null])),
      fck: null,
      fy: null,
      notes: null
    };
  }

  function unitToMm(unit) {
    const value = String(unit || 'mm').toLowerCase().replace(/\s+/g, '');
    if (value === 'm' || value === 'meter' || value === 'meters') return 1000;
    if (value === 'cm' || value === 'centimeter' || value === 'centimeters') return 10;
    if (value === 'ft' || value === 'foot' || value === 'feet' || value === "'" || value === '′') return 304.8;
    if (value === 'in' || value === 'inch' || value === 'inches' || value === '"' || value === '″') return 25.4;
    return 1;
  }

  function toMm(value, unit) {
    return Math.round(Number(value) * unitToMm(unit) * 10) / 10;
  }

  function findLabeledDimension(text, labels) {
    const names = labels.join('|');
    const patterns = [
      new RegExp(`\\b(?:${names})\\b\\s*(?:of|is|=|:)?\\s*(${NUMBER})\\s*(${UNIT})`, 'i'),
      new RegExp(`(${NUMBER})\\s*(${UNIT})\\s*\\b(?:${names})\\b`, 'i')
    ];
    for (const pattern of patterns) {
      const match = pattern.exec(text);
      if (match) {
        if (!match[2] && /^\s*(?:x|×|by)\b/i.test(text.slice(match.index + match[0].length))) continue;
        const number = match[1];
        const unit = match[2] || '';
        return toMm(number, unit);
      }
    }
    return null;
  }

  function findDimensionPairs(text) {
    const pattern = new RegExp(`(${NUMBER})\\s*(${UNIT})\\s*(?:x|×|by)\\s*(${NUMBER})\\s*(${UNIT})`, 'gi');
    const pairs = [];
    for (const match of text.matchAll(pattern)) {
      const sharedUnit = match[2] || match[4] || 'mm';
      pairs.push({
        first: toMm(match[1], match[2] || sharedUnit),
        second: toMm(match[3], match[4] || sharedUnit),
        start: match.index,
        end: match.index + match[0].length
      });
    }
    return pairs;
  }

  function findUnlabeledLength(text, pairs) {
    const pattern = new RegExp(`(${NUMBER})\\s*(${UNIT})`, 'gi');
    for (const match of text.matchAll(pattern)) {
      const position = match.index;
      if (pairs.some((pair) => position >= pair.start && position < pair.end)) continue;
      if (/\b(?:m|cm|mm|ft|feet|in|inch|inches)\b|["″′']/i.test(match[2] || '')) {
        return toMm(match[1], match[2]);
      }
    }
    return null;
  }

  function setField(parsed, field, value) {
    if (Object.hasOwn(parsed.fields, field) && parsed.fields[field] === null) {
      parsed.fields[field] = value;
    }
  }

  function classifyMember(text) {
    if (/\b(?:retaining\s+)?walls?\b/i.test(text)) return 'wall';
    if (/\b(?:footings?|foundations?)\b/i.test(text)) return 'foot';
    if (/\bslabs?\b/i.test(text)) return 'slab';
    if (/\b(?:columns?|col|pillars?)\b/i.test(text)) return 'col';
    if (/\b(?:beams?|girders?)\b/i.test(text)) return 'beam';
    return null;
  }

  function barContext(text, index, length) {
    const start = Math.max(0, index - 36);
    const context = text.slice(start, index + length + 18).toLowerCase();
    const barPosition = index - start;
    const roles = [...context.matchAll(/\b(bottom|lower|top|upper|vertical|longitudinal|main)\b/g)];
    const precedingRole = roles.filter((role) => role.index <= barPosition).at(-1);
    const followingRole = roles.find((role) => role.index > barPosition);
    const role = precedingRole?.[1] || followingRole?.[1];
    return { text: context, role };
  }

  function parseBarGroup(parsed, context, count, diameter) {
    const type = parsed.member;
    if (!type) return;
    if (type === 'beam') {
      if (/\b(?:stirrups?|links?|ties?)\b/.test(context.text)) return;
      if (/\b(?:bottom|lower)\b/.test(context.role || '')) {
        setField(parsed, 'botN', Number(count));
        setField(parsed, 'botD', Number(diameter));
      } else if (/\b(?:top|upper)\b/.test(context.role || '')) {
        setField(parsed, 'topN', Number(count));
        setField(parsed, 'topD', Number(diameter));
      }
    } else if (type === 'col' && /\b(?:vertical|longitudinal|main)\b/.test(context.role || '')) {
      setField(parsed, 'vN', Number(count));
      setField(parsed, 'vD', Number(diameter));
    }
  }

  function parseLongitudinalBars(parsed, text) {
    const patterns = [
      new RegExp(`(\\d+)\\s*(?:-\\s*|#\\s*|t\\s*|ø\\s*|dia(?:meter)?\\s*|nos?\\s+(?:of\\s*)?|bars?\\s+(?:of\\s*)?|\\s+)(\\d+(?:\\.\\d+)?)(?:\\s*mm)?`, 'gi'),
      new RegExp(`(\\d+(?:\\.\\d+)?)\\s*mm\\s*(?:dia(?:meter)?\\s*)?(\\d+)\\s*(?:(?:bottom|top|main|vertical|longitudinal)\\s*)?(?:nos?|bars?)`, 'gi')
    ];
    for (const pattern of patterns) {
      for (const match of text.matchAll(pattern)) {
        const reverse = pattern === patterns[1];
        const count = reverse ? match[2] : match[1];
        const diameter = reverse ? match[1] : match[2];
        parseBarGroup(parsed, barContext(text, match.index, match[0].length), count, diameter);
      }
    }
  }

  function parseStirrups(parsed, text) {
    const pattern = new RegExp(`(\\d+(?:\\.\\d+)?)\\s*mm?\\s*(?:dia(?:meter)?\\s*)?(?:stirrups?|ties?|links?)\\s*(?:@|at)\\s*(\\d+(?:\\.\\d+)?)`, 'i');
    const reverse = new RegExp(`(?:stirrups?|ties?|links?)\\s*(?:dia(?:meter)?\\s*)?(\\d+(?:\\.\\d+)?)\\s*mm?\\s*(?:@|at)\\s*(\\d+(?:\\.\\d+)?)`, 'i');
    let match = pattern.exec(text);
    if (!match) match = reverse.exec(text);
    if (match) {
      setField(parsed, 'stD', Number(match[1]));
      if (parsed.member === 'col') setField(parsed, 's', Number(match[2]));
      else if (parsed.member === 'beam') {
        const context = text.slice(Math.max(0, match.index - 24), match.index).toLowerCase();
        setField(parsed, /\bmid\b/.test(context) ? 's2' : 's1', Number(match[2]));
      }
    }
    if (parsed.member === 'col' && parsed.fields.s === null) {
      const spacing = /(?:tie|ties|stirrups?|links?).{0,24}?(?:@|at)\s*(\d+(?:\.\d+)?)/i.exec(text);
      if (spacing) setField(parsed, 's', Number(spacing[1]));
    }
  }

  function parseMesh(parsed, text) {
    if (!['slab', 'foot'].includes(parsed.member)) return;
    const group = '(main|primary|distribution|secondary|both\\s+directions)';
    const patterns = [
      new RegExp(`\\b${group}\\b.{0,30}?(\\d+(?:\\.\\d+)?)\\s*mm?\\s*(?:dia\\s*)?(?:@|at)\\s*(\\d+(?:\\.\\d+)?)`, 'gi'),
      new RegExp(`(\\d+(?:\\.\\d+)?)\\s*mm?\\s*(?:dia\\s*)?(?:@|at)\\s*(\\d+(?:\\.\\d+)?).{0,24}?\\b${group}\\b`, 'gi')
    ];
    for (let i = 0; i < patterns.length; i++) {
      for (const match of text.matchAll(patterns[i])) {
        const label = (i === 0 ? match[1] : match[3]).toLowerCase();
        const dia = Number(i === 0 ? match[2] : match[1]);
        const spacing = Number(i === 0 ? match[3] : match[2]);
        const fields = label.startsWith('dist') || label === 'secondary'
          ? ['byD', 'byS']
          : ['bxD', 'bxS'];
        setField(parsed, fields[0], dia);
        setField(parsed, fields[1], spacing);
        if (label.startsWith('both')) {
          setField(parsed, 'byD', dia);
          setField(parsed, 'byS', spacing);
        }
      }
    }
  }

  function findEssentialFields(parsed) {
    const required = {
      beam: ['b', 'D', 'L'],
      col: ['b', 'D', 'H'],
      slab: ['L', 'B', 'T'],
      foot: ['L', 'B', 'T'],
      wall: ['L', 'H', 't', 'B', 'T']
    }[parsed.member] || ['member'];
    return required.filter((key) => key === 'member' ? !parsed.member : parsed.fields[key] === null);
  }

  function findUnknownWords(text) {
    const words = text.toLowerCase().match(/\p{L}+/gu) || [];
    return [...new Set(words.filter((word) => !WORDS.has(word) && !/^m\d+$/.test(word) && !/^fe$/.test(word)))];
  }

  function parseRuleInput(input) {
    const text = String(input ?? '').slice(0, 300).replace(/[’‘]/g, "'");
    const parsed = emptyParsed();
    parsed.member = classifyMember(text);
    if (/\bcantilever\b/i.test(text)) parsed.support = 'cantilever';
    else if (/\bcontinuous\b/i.test(text)) parsed.support = 'continuous';
    else if (/\bsimply\s+supported\b/i.test(text)) parsed.support = 'simply_supported';

    const grade = /\bM\s*(20|25|30|35|40)\b/i.exec(text);
    if (grade) parsed.fck = Number(grade[1]);
    const steel = /\bFe\s*(415|500|550)\b/i.exec(text);
    if (steel) parsed.fy = Number(steel[1]);

    const pairs = findDimensionPairs(text);
    if (parsed.member === 'beam') {
      if (pairs[0]) {
        setField(parsed, 'b', pairs[0].first);
        setField(parsed, 'D', pairs[0].second);
      }
      setField(parsed, 'L', findUnlabeledLength(text, pairs));
      if (parsed.fields.L === null) setField(parsed, 'L', findLabeledDimension(text, ['span', 'length', 'long']));
      setField(parsed, 'b', findLabeledDimension(text, ['width', 'wide']));
      setField(parsed, 'D', findLabeledDimension(text, ['depth', 'deep']));
    } else if (parsed.member === 'col') {
      if (pairs[0]) {
        setField(parsed, 'b', pairs[0].first);
        setField(parsed, 'D', pairs[0].second);
      }
      setField(parsed, 'H', findLabeledDimension(text, ['height', 'high', 'tall']));
      setField(parsed, 'b', findLabeledDimension(text, ['width', 'wide']));
      setField(parsed, 'D', findLabeledDimension(text, ['depth', 'deep']));
      if (/\bcircular\b/i.test(text)) setField(parsed, 'shape', 1);
    } else if (parsed.member === 'slab' || parsed.member === 'foot') {
      if (pairs[0]) {
        setField(parsed, 'L', pairs[0].first);
        setField(parsed, 'B', pairs[0].second);
      }
      setField(parsed, 'L', findLabeledDimension(text, ['length', 'long']));
      setField(parsed, 'B', findLabeledDimension(text, ['width', 'wide']));
      setField(parsed, 'T', findLabeledDimension(text, ['thickness', 'thick']));
    } else if (parsed.member === 'wall') {
      setField(parsed, 'L', findLabeledDimension(text, ['length', 'long']));
      setField(parsed, 'H', findLabeledDimension(text, ['height', 'high', 'tall']));
      setField(parsed, 't', findLabeledDimension(text, ['stem thickness', 'thickness', 'thick']));
      setField(parsed, 'B', findLabeledDimension(text, ['base width', 'base']));
      setField(parsed, 'T', findLabeledDimension(text, ['base thickness']));
      setField(parsed, 'Lt', findLabeledDimension(text, ['toe']));
    }
    setField(parsed, 'c', findLabeledDimension(text, ['cover']));

    if (parsed.member === 'wall') {
      const wallGroups = [
        [/earth(?:\s+face|\s+side)/i, 'v1D', 'v1S'],
        [/front(?:\s+face|\s+side)?/i, 'v2D', 'v2S'],
        [/horizontal/i, 'hD', 'hS'],
        [/base\s+transverse/i, 'btD', 'btS'],
        [/base\s+longitudinal/i, 'blD', 'blS']
      ];
      for (const [label, diaKey, spacingKey] of wallGroups) {
        const match = new RegExp(`${label.source}.{0,30}?(\\d+(?:\\.\\d+)?)\\s*mm?\\s*(?:dia\\s*)?(?:@|at)\\s*(\\d+(?:\\.\\d+)?)`, 'i').exec(text);
        if (match) {
          setField(parsed, diaKey, Number(match[1]));
          setField(parsed, spacingKey, Number(match[2]));
        }
      }
    }
    parseLongitudinalBars(parsed, text);
    parseStirrups(parsed, text);
    parseMesh(parsed, text);

    const unknownWords = findUnknownWords(text);
    return {
      values: parsed,
      unknownWords,
      missingEssential: findEssentialFields(parsed),
      shouldUseLLM: unknownWords.length > 0 || findEssentialFields(parsed).length > 0
    };
  }

  function isNumber(value) {
    return typeof value === 'number' && Number.isFinite(value);
  }

  function validateParsed(candidate) {
    const values = emptyParsed();
    const warnings = [];
    if (candidate && MEMBER_ENUM.includes(candidate.member)) values.member = candidate.member;
    else if (candidate?.member != null) warnings.push(`Unknown member type "${String(candidate.member)}" was ignored.`);
    if (candidate && SUPPORT_ENUM.includes(candidate.support)) values.support = candidate.support;
    else if (candidate?.support != null) warnings.push('Unknown support condition was ignored.');

    if (candidate?.member && !values.member) {
      warnings.push('Member fields were ignored because the member type was not recognized.');
    } else {
      const allowed = new Set(MEMBER_FIELDS[values.member] || []);
      for (const key of FIELD_IDS) {
        const value = candidate?.fields?.[key];
        if (value == null) continue;
        if (!allowed.has(key)) {
          warnings.push(`${key} is not an input for this member type and was ignored.`);
          continue;
        }
        if (!isNumber(value) || value < 0) {
          warnings.push(`${key} must be a finite nonnegative number; the value was ignored.`);
          continue;
        }
        if (RANGES[key] && (value < RANGES[key][0] || value > RANGES[key][1])) {
          warnings.push(`${key}=${value} is outside ${RANGES[key][0]}–${RANGES[key][1]}; the value was ignored.`);
          continue;
        }
        if (/(?:N)$/.test(key) && !Number.isInteger(value)) {
          warnings.push(`${key} must be a whole number; the value was ignored.`);
          continue;
        }
        if (FIELD_ENUMS[key] && !FIELD_ENUMS[key].includes(value)) {
          warnings.push(`${key}=${value} is not an allowed option; the value was ignored.`);
          continue;
        }
        if (/D$/.test(key) && key !== 'D') {
          if (value !== 0 && !BAR_DIAMETERS.includes(value)) {
            warnings.push(`${key}=${value} mm is not an allowed bar diameter; the value was ignored.`);
            continue;
          }
        }
        if (key === 'D2' && value > 0 && value < 100) {
          warnings.push(`D2=${value} mm must be 0 or at least 100; the value was ignored.`);
          continue;
        }
        values.fields[key] = value;
      }
    }

    const grades = { fck: [20, 25, 30, 35, 40], fy: [415, 500, 550] };
    for (const key of Object.keys(grades)) {
      const value = candidate?.[key];
      if (value == null) continue;
      if (isNumber(value) && grades[key].includes(value)) values[key] = value;
      else warnings.push(`${key}=${String(value)} is not an allowed grade; the value was ignored.`);
    }
    if (candidate?.notes != null) {
      if (typeof candidate.notes === 'string') values.notes = candidate.notes.slice(0, 300);
      else warnings.push('Non-text notes were ignored.');
    }
    return { values, warnings, missingEssential: findEssentialFields(values) };
  }

  function readLLMResponse(response) {
    if (typeof response === 'string') {
      try {
        return JSON.parse(response);
      } catch {
        return null;
      }
    }
    if (response && typeof response === 'object' && !Array.isArray(response)) return response;
    return null;
  }

  function mergeParsed(ruleResult, llmResponse) {
    const llm = readLLMResponse(llmResponse);
    const merged = emptyParsed();
    const warnings = [];
    if (llm) {
      if (llm.member != null) merged.member = llm.member;
      if (llm.support != null) merged.support = llm.support;
      if (llm.fck != null) merged.fck = llm.fck;
      if (llm.fy != null) merged.fy = llm.fy;
      if (llm.notes != null) merged.notes = llm.notes;
      for (const key of FIELD_IDS) if (llm.fields?.[key] != null) merged.fields[key] = llm.fields[key];
    } else if (llmResponse != null) {
      warnings.push('The language service response could not be read; using the rule-parser results only.');
    }

    const rule = ruleResult?.values || ruleResult;
    if (rule && MEMBER_ENUM.includes(rule.member)) merged.member = rule.member;
    if (rule?.support != null) merged.support = rule.support;
    if (rule?.fck != null) merged.fck = rule.fck;
    if (rule?.fy != null) merged.fy = rule.fy;
    for (const key of FIELD_IDS) if (rule?.fields?.[key] != null) merged.fields[key] = rule.fields[key];
    if (rule?.notes != null) merged.notes = rule.notes;

    const checked = validateParsed(merged);
    return {
      ...checked,
      warnings: [...warnings, ...checked.warnings],
      unknownWords: ruleResult?.unknownWords || []
    };
  }

  const api = {
    BAR_DIAMETERS,
    FIELD_IDS,
    FIELD_ENUMS,
    MEMBER_ENUM,
    MEMBER_FIELDS,
    RANGES,
    SUPPORT_ENUM,
    emptyParsed,
    findEssentialFields,
    mergeParsed,
    parseRuleInput,
    toMm,
    validateParsed
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.RebarMemberParser = api;
})(typeof globalThis === 'undefined' ? this : globalThis);
