"""Trust anchors for the owner-approved transfer. No serialized artifacts in Git."""
PACKAGE_SHA256 = "898c70afed1d9fb62a274adc6730a780e47040e413a51e68ebf8117ab5c33f3f"
PACKAGE_SIZE = 24698
FILES = {'diabetes/diabetes_checksums.sha256': (366,
                                        '6a461dedda15e0103c845bfdf5290731786f57c6081966acb0e3191e6e4b145a'),
 'diabetes/diabetes_evaluation.json': (3368,
                                       'b1b9aedb181e1fb3800ef8a2f8b3d5742eddae4ed10dcf53b086174e26713f57'),
 'diabetes/diabetes_feature_schema.json': (1375,
                                           '99972eb9ecd1c979f5147f23f02981c4d27b550a88c691482ecbc9f128024982'),
 'diabetes/diabetes_metadata.json': (2175,
                                     '7114b1a5678e582982bb610bd3805b66dc35e9fd23063d1d2d73fea7fca26366'),
 'diabetes/diabetes_pipeline.joblib': (4930,
                                       'bc9e1eb2d486d9033eff302b700f814f842798fc3e69efc022c30d6033b5ff4f'),
 'docs/CODESPACES_INTEGRATION_SPEC.md': (10561,
                                         '05974017616a3a54cace32af90cf9866f8b46ced1559667a20ba8129d6d6330e'),
 'docs/DATASET_PROVENANCE.md': (7090,
                                '404127f8db75e93d17b74d97c40b4efd0d80a1e5671b10f1cbf5ef377d36a4df'),
 'heart/heart_checksums.sha256': (354,
                                  'c45a111d9a407f754bb0f6291b4c03d1cfa49f8ed81c1b352419178e7d213daa'),
 'heart/heart_evaluation.json': (3301,
                                 '5a402d5bd5cab150ede84a4f152f694a7bb63837b3ae062129ec6536d90cb42a'),
 'heart/heart_feature_schema.json': (2111,
                                     '35c2de4617bb63dd19a70671a0a4a79185c3531e879178dd0306bb3f18f05a7a'),
 'heart/heart_metadata.json': (2054,
                               'd9b94a453be77c9dec5136d7819939c6445efe10b4e5989c76cb5bdebf7873b8'),
 'heart/heart_pipeline.joblib': (2355,
                                 '04b37d4efc79c8c5a7727fbdb3f2b6e9e4af27642335271a35410d364982ac21'),
 'requirements-inference.txt': (369,
                                'f91641870e85a19bf4567b4405c0e9f8f0f9f76d4d53abca399e369f59a2beea')}
DEPENDENCIES = {'numpy': '2.1.3', 'pandas': '2.3.3', 'scipy': '1.16.3', 'scikit-learn': '1.6.1', 'joblib': '1.6.0'}
FEATURES = {'heart': ['age', 'sex', 'cp', 'trestbps', 'chol', 'fbs', 'restecg', 'thalach', 'exang', 'oldpeak', 'slope', 'ca', 'thal'], 'diabetes': ['glucose', 'blood_pressure', 'skin_thickness', 'insulin', 'bmi', 'diabetes_pedigree_function', 'age']}
