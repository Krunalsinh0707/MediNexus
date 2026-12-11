"""Canonical research feature rules shared by API and isolated worker."""
import math
from .artifacts import ResearchUnavailable
from .trust import FEATURES

# Numeric rules correspond to pinned schema; categorical rules retain UCI codes.
RULES = {
    'heart': {
        'age': (18, 110), 'sex': {0, 1}, 'cp': {1, 2, 3, 4},
        'trestbps': (60, 260), 'chol': (80, 700), 'fbs': {0, 1},
        'restecg': {0, 1, 2}, 'thalach': (50, 240), 'exang': {0, 1},
        'oldpeak': (0, 10), 'slope': {1, 2, 3}, 'ca': {0, 1, 2, 3}, 'thal': {3, 6, 7},
    },
    'diabetes': {
        'glucose': (20, 600), 'blood_pressure': (20, 180), 'skin_thickness': (1, 120),
        'insulin': (1, 1200), 'bmi': (10, 80), 'diabetes_pedigree_function': (0, 5), 'age': (21, 110),
    },
}
OPTIONAL = {'heart': ['ca', 'thal'], 'diabetes': ['skin_thickness', 'insulin']}


def validate_features(slug, data):
    if slug not in FEATURES or not isinstance(data, dict) or set(data) != set(FEATURES[slug]):
        raise ValueError('Unexpected or missing features')
    for name, rule in RULES[slug].items():
        v = data[name]
        if v is None and name in OPTIONAL[slug]:
            continue
        if type(v) not in (int, float) or not math.isfinite(v):
            raise ValueError('Features require finite numeric values')
        if isinstance(rule, set):
            if v not in rule or not float(v).is_integer():
                raise ValueError('Invalid category')
        elif not rule[0] <= v <= rule[1]:
            raise ValueError('Unsupported feature value')
    return data


def validate_schema(slug, schema):
    try:
        fs = schema['features']
        if [f['name'] for f in fs] != FEATURES[slug]:
            raise ValueError()
        for f in fs:
            rule = RULES[slug][f['name']]
            if f.get('nullable', False) != (f['name'] in OPTIONAL[slug]):
                raise ValueError()
            if isinstance(rule, set):
                # ca is a bounded integer in integration specification.
                allowed = set(map(int, f['encoding'])) if 'encoding' in f else set(range(f['min'], f['max'] + 1))
                if allowed != rule:
                    raise ValueError()
            elif (f['min'], f['max']) != rule:
                raise ValueError()
    except (KeyError, TypeError, ValueError):
        raise ResearchUnavailable('ARTIFACT_INTEGRITY_FAILURE') from None
