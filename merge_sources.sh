#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat <<'HELP'
Usage: merge_sources.sh [-d DIRECTORY] [-e EXTENSION] [-n DEPTH] [-o OUTPUT]
  -d, --dir       Source directory (default: .)
  -e, --ext       File extension, with or without dot (default: ts)
  -n, --depth     Subdirectory depth: 0 = root only, -1 = unlimited (default)
  -o, --output    Output file (default: merged.<extension>)
  -h, --help      Show help
Example: ./merge_sources.sh -d ./src -e ts -n 3 -o combined.txt
Output is a source listing, not necessarily a compilable program.
HELP
}
root=.
ext=ts
depth=-1
output=
while (($#)); do
  case "$1" in
    -h|--help) usage; exit 0 ;;
    -d|--dir|-e|--ext|-n|--depth|-o|--output)
      (($# >= 2)) || { echo "Missing value for $1" >&2; exit 2; }
      case "$1" in
        -d|--dir) root=$2 ;;
        -e|--ext) ext=$2 ;;
        -n|--depth) depth=$2 ;;
        -o|--output) output=$2 ;;
      esac
      shift 2 ;;
    *) echo "Unknown option: $1" >&2; usage >&2; exit 2 ;;
  esac
done
ext=${ext#.}
[[ $ext =~ ^[[:alnum:]_+-]+([.][[:alnum:]_+-]+)*$ ]] || { echo 'Invalid extension' >&2; exit 2; }
[[ $depth == -1 || $depth =~ ^(0|[1-9][0-9]{0,8})$ ]] || { echo 'Invalid depth' >&2; exit 2; }
[[ -d $root ]] || { echo "Directory not found: $root" >&2; exit 2; }
output=${output:-merged.$ext}
root=$(realpath -- "$root")
output=$(realpath -m -- "$output")
[[ ! -d $output ]] || { echo 'Output is a directory' >&2; exit 2; }
mkdir -p -- "$(dirname -- "$output")"
tmp=$(mktemp -- "$(dirname -- "$output")/.merge-sources.XXXXXXXX")
listing=$(mktemp) || { rm -f -- "$tmp"; exit 1; }
trap 'rm -f -- "$tmp" "$listing"' EXIT
args=()
[[ $depth == -1 ]] || args=(-maxdepth "$((depth + 1))")
# NUL delimiters preserve spaces and other unusual filename characters.
find "$root" "${args[@]}" -type f -name "*.$ext" -print0 | LC_ALL=C sort -z > "$listing"
count=0
while IFS= read -r -d '' file; do
  [[ $file != "$output" && $file != "$tmp" && $file != "$listing" ]] || continue
  [[ ! -e $output || ! $file -ef $output ]] || continue
  relative=${file#"${root%/}/"}
  # Escape control characters in headers without changing source contents.
  printf -v header '%q' "$relative"
  case "$ext" in
    py|sh|bash|zsh|rb|pl|yaml|yml|toml|conf|ini|r|R|ps1) printf '# ===== FILE: %s =====\n' "$header" ;;
    sql|lua|hs) printf -- '-- ===== FILE: %s =====\n' "$header" ;;
    css) printf '/* ===== FILE: %s ===== */\n' "$header" ;;
    html|xml|vue|svelte|md) printf '<!-- ===== FILE: %s ===== -->\n' "${header//--/- -}" ;;
    *) printf '// ===== FILE: %s =====\n' "$header" ;;
  esac
  cat -- "$file"
  printf '\n\n'
  count=$((count + 1))
done < "$listing" > "$tmp"
if ((count == 0)); then
  echo "No .$ext files found; output left unchanged." >&2
  exit 1
fi
mv -fT -- "$tmp" "$output"
printf 'Merged %d files into %s\n' "$count" "$output"
