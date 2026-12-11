from pathlib import Path
import json,html,statistics
d=Path('site/v021')
data=json.loads((d/'test.json').read_text())
rows=data['out']
synth=json.loads((d/'synthesis.json').read_text())
s='''
