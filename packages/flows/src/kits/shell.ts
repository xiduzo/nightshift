export const JSON_STRING_FUNCTION = `json() { printf '"%s"' "$(printf '%s' "$1" | tr '\\n\\r\\t' '   ' | sed 's/\\\\/\\\\\\\\/g; s/"/\\\\"/g')"; }`;
