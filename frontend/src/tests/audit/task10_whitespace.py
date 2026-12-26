"""Check committed baseline..HEAD, staged and unstaged tracked whitespace."""
import argparse
from pathlib import Path
import subprocess
import sys


def check_whitespace(repository, baseline, stream=sys.stdout):
    repository = Path(repository).resolve()
    captured = subprocess.check_output(
        ['git', 'rev-parse', '--verify', baseline + '^{commit}'], cwd=repository, text=True).strip()
    print('Captured baseline SHA:', captured, file=stream, flush=True)
    failed = False
    for scope, args in [
        ('committed branch diff', ['diff', '--check', captured, 'HEAD']),
        ('staged tracked changes', ['diff', '--cached', '--check']),
        ('unstaged tracked changes', ['diff', '--check']),
    ]:
        command = ['git', *args]
        print(f'{scope}: {subprocess.list2cmdline(command)}', file=stream, flush=True)
        result = subprocess.run(command, cwd=repository, stdout=subprocess.PIPE,
                                stderr=subprocess.STDOUT, text=True, encoding='utf-8', errors='replace')
        print(result.stdout, end='', file=stream)
        print(f'{scope}: exit {result.returncode}', file=stream, flush=True)
        failed |= result.returncode != 0
    return int(failed)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--repository', type=Path, required=True)
    parser.add_argument('--baseline', required=True, help='Immutable baseline commit SHA captured by runner')
    args = parser.parse_args()
    raise SystemExit(check_whitespace(args.repository, args.baseline))
