"""Verify pinned bytes and private local storage before any deserialization."""
import hashlib
import json
import os
from pathlib import Path
import stat
import zipfile

from .trust import FILES, FEATURES, PACKAGE_SHA256, PACKAGE_SIZE


class ResearchUnavailable(Exception):
    """Public-safe error code; never include paths, payloads or library errors."""
    def __init__(self, code):
        self.code = code
        super().__init__(code)


def protected_path(path, *, directory=False):
    p = Path(path)
    if not p.is_absolute() or '..' in p.parts:
        raise ResearchUnavailable('ARTIFACT_UNTRUSTED')
    # Private artifact leaf, non-writable ancestors; reject symlink components.
    for part in [*reversed(p.parents), p]:
        s = part.lstat()
        if stat.S_ISLNK(s.st_mode) or s.st_uid not in {0, os.getuid()} or s.st_mode & 0o022:
            raise ResearchUnavailable('ARTIFACT_UNTRUSTED')
    s = p.stat()
    if s.st_uid != os.getuid() or s.st_mode & 0o077:
        raise ResearchUnavailable('ARTIFACT_UNTRUSTED')
    if directory != stat.S_ISDIR(s.st_mode) or (not directory and not stat.S_ISREG(s.st_mode)):
        raise ResearchUnavailable('ARTIFACT_UNTRUSTED')
    repo = Path(__file__).resolve().parents[3]
    if p.is_relative_to(repo):
        raise ResearchUnavailable('ARTIFACT_UNTRUSTED')
    return p


def verified_bytes(root, name):
    expected_size, expected_hash = FILES[name]
    try:
        p = protected_path(Path(root) / name)
        fd = os.open(p, os.O_RDONLY | os.O_NOFOLLOW)
        with os.fdopen(fd, 'rb') as f:
            data = f.read(expected_size + 1)
        if len(data) != expected_size or hashlib.sha256(data).hexdigest() != expected_hash:
            raise ResearchUnavailable('ARTIFACT_INTEGRITY_FAILURE')
        return data
    except FileNotFoundError:
        raise ResearchUnavailable('ARTIFACT_UNAVAILABLE') from None


def verify_model(root, slug):
    if slug not in FEATURES:
        raise ResearchUnavailable('MODEL_UNKNOWN')
    try:
        protected_path(root, directory=True)
        docs = {kind: json.loads(verified_bytes(root, f'{slug}/{slug}_{kind}.json'))
                for kind in ('metadata', 'feature_schema', 'evaluation')}
        meta, schema, evaluation = (docs[k] for k in ('metadata', 'feature_schema', 'evaluation'))
        if (meta['model_slug'] != slug or meta['version'] != '1.0.0'
                or schema['model_version'] != '1.0.0' or evaluation['model_version'] != '1.0.0'
                or [f['name'] for f in schema['features']] != FEATURES[slug]
                or evaluation['clinically_validated'] is not False
                or meta['pipeline_sha256'] != FILES[f'{slug}/{slug}_pipeline.joblib'][1]):
            raise ResearchUnavailable('ARTIFACT_INTEGRITY_FAILURE')
        pipeline = verified_bytes(root, f'{slug}/{slug}_pipeline.joblib')
        return docs, pipeline
    except FileNotFoundError:
        raise ResearchUnavailable('ARTIFACT_UNAVAILABLE') from None
    except (ValueError, KeyError, TypeError):
        raise ResearchUnavailable('ARTIFACT_INTEGRITY_FAILURE') from None
    except OSError:
        raise ResearchUnavailable('ARTIFACT_UNTRUSTED') from None


def extract_package(archive, destination):
    """Owner-invoked provisioning only. Verify everything before creating output."""
    if Path(archive).stat().st_size != PACKAGE_SIZE:
        raise ResearchUnavailable('PACKAGE_INTEGRITY_FAILURE')
    with Path(archive).open('rb') as stream:
        raw = stream.read(PACKAGE_SIZE + 1)
    if len(raw) != PACKAGE_SIZE or hashlib.sha256(raw).hexdigest() != PACKAGE_SHA256:
        raise ResearchUnavailable('PACKAGE_INTEGRITY_FAILURE')
    with zipfile.ZipFile(archive) as z:
        infos = z.infolist()
        names = [i.filename for i in infos]
        if len(names) != len(set(names)) or set(names) != set(FILES) | {'TRANSFER_MANIFEST.json'}:
            raise ResearchUnavailable('PACKAGE_INTEGRITY_FAILURE')
        for i in infos:
            p = Path(i.filename)
            mode = i.external_attr >> 16
            if (p.is_absolute() or '..' in p.parts or '\\' in i.filename
                    or not stat.S_ISREG(mode) or mode & 0o111):
                raise ResearchUnavailable('PACKAGE_INTEGRITY_FAILURE')
        if z.testzip() is not None:
            raise ResearchUnavailable('PACKAGE_INTEGRITY_FAILURE')
        manifest = json.loads(z.read('TRANSFER_MANIFEST.json'))
        entries = manifest['files']
        if len(entries) != len(FILES) or {e['path'] for e in entries} != set(FILES):
            raise ResearchUnavailable('PACKAGE_INTEGRITY_FAILURE')
        for e in entries:
            if (e['size_bytes'], e['sha256']) != FILES[e['path']]:
                raise ResearchUnavailable('PACKAGE_INTEGRITY_FAILURE')
        for name, (size, digest) in FILES.items():
            b = z.read(name)
            if len(b) != size or hashlib.sha256(b).hexdigest() != digest:
                raise ResearchUnavailable('PACKAGE_INTEGRITY_FAILURE')
        for slug in FEATURES:
            expected = {f'{slug}_{kind}': FILES[f'{slug}/{slug}_{kind}'][1]
                        for kind in ('pipeline.joblib', 'metadata.json', 'feature_schema.json', 'evaluation.json')}
            lines = z.read(f'{slug}/{slug}_checksums.sha256').decode().splitlines()
            actual = {line.split()[1]: line.split()[0] for line in lines}
            if actual != expected:
                raise ResearchUnavailable('PACKAGE_INTEGRITY_FAILURE')
        dest = Path(destination)
        if dest.exists():
            raise ResearchUnavailable('DESTINATION_EXISTS')
        protected_path(dest.parent, directory=True)
        dest.mkdir(mode=0o700)
        for name in names:
            target = dest / name
            target.parent.mkdir(mode=0o700, exist_ok=True)
            with target.open('xb') as f:
                os.chmod(target, 0o600)
                f.write(z.read(name))
        for slug in FEATURES:
            verify_model(dest, slug)
