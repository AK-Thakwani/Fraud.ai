import re
import os
import shutil

base_path = r"e:\Fraud.ai"

if not os.path.exists(base_path):
    print("Base path not found.")
    exit(1)

# 1. Replace README.md
src_readme = os.path.join(base_path, "FRAUD_AI_IMPROVED_README.md")
dest_readme = os.path.join(base_path, "README.md")
if os.path.exists(src_readme):
    shutil.copy(src_readme, dest_readme)
    print(f"Copied README to {dest_readme}")

# 2. Extract templates
templates_path = os.path.join(base_path, "DOCUMENTATION_TEMPLATES.md")
if not os.path.exists(templates_path):
    print("Templates not found")
    exit(1)

with open(templates_path, "r", encoding="utf-8") as f:
    content = f.read()

# Pattern explanation:
# ## followed by digit(s) and dot.
# Then space(s)
# Then the filepath, which may have letters, numbers, _, -, ., /
# Then some optional text, newlines, and a code block indicator.
# We extract the content inside the code block.
pattern = re.compile(r"## \d+\.\s+([a-zA-Z0-9_/\.-]+).*?\n```[a-z]*\n(.*?)```", re.DOTALL)

for match in pattern.finditer(content):
    rel_path = match.group(1).strip()
    file_content = match.group(2)
    
    # We only want to generate these files, make sure the path is safe
    full_path = os.path.join(base_path, rel_path.replace("/", os.sep))
    print(f"Detected file to generate: {full_path}")
    
    os.makedirs(os.path.dirname(full_path) or base_path, exist_ok=True)
    with open(full_path, "w", encoding="utf-8") as out:
        out.write(file_content.strip() + "\n")
    print(f"Generated {full_path}")
    
print("Documentation improvements applied successfully.")
