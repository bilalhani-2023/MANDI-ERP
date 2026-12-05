"""Deterministic literal-source coverage, not a claim of semantic/functional completeness."""
import hashlib,json,re,sys
from pathlib import Path
root=Path(__file__).resolve().parents[1]
source=root/'Documentation/MANDI-INVENTORY-OMEGA-SPECIFICATION.md'
raw=source.read_bytes(); text=raw.decode('utf-8-sig')
section='preamble'; module=None; seq={}; entries=[]; acceptance=[]; bullets={}; module_names={}
for n,line in enumerate(text.splitlines(),1):
    line=line.strip()
    if not line or line=='---': continue
    h=re.match(r'^## (\d+)\. (.*)$',line)
    if h:
        section=h[1]; m=re.match(r'(INV-\d+)\s+—\s+(.*)',h[2]); module=m[1] if m else None
        if m: module_names[module]=m[2]
    if line.startswith('#'): continue
    group=module or 'S'+section
    seq[group]=seq.get(group,0)+1
    kind='bullet' if line.startswith('- ') else 'numbered' if re.match(r'^\d+\. ',line) else 'clause'
    rid=f'OMEGA-{group}-{seq[group]:03d}'
    record={'id':rid,'module':module,'section':section,'source_line':n,'text':line,'kind':kind,'implementation_refs':[],'test_refs':[],'verification_state':'not_evaluated'}
    if module and kind=='bullet': bullets[module]=bullets.get(module,0)+1
    if section=='43' and kind=='numbered': acceptance.append(rid)
    entries.append(record)
# Link only changes this iteration can actually establish at source level.
links={'Unlimited category hierarchy.','Categories and subcategories.','Prevent circular category structures and invalid attribute inheritance.'}
for r in entries:
    if r['module']=='INV-02' and r['text'].removeprefix('- ') in links:
        r['implementation_refs']=['ManagerServer/Model/MandiInventoryCategory.cs','ManagerServer/Core/MandiCategoryRules.cs','ManagerServer/Model/InventoryItem.cs']
        r['test_refs']=['MandiTests/ItemMetadata/Program.cs']
        r['verification_state']='source_changed_csharp_not_executed' if 'inheritance' not in r['text'] else 'partial_source_changed_csharp_not_executed'
for r in entries:
    if r['section']=='43' and r['text'].startswith('2. Create hierarchical categories'):
        r['implementation_refs']=['ManagerServer/Core/MandiCategoryRules.cs','ManagerServer/Model/MandiInventoryCategory.cs']
        r['test_refs']=['MandiTests/ItemMetadata/Program.cs']
        r['verification_state']='source_changed_csharp_not_executed'
# CORE01 source checkpoint: explicitly distinguish a partial server implementation from executed evidence.
core_ids={'OMEGA-INV-10-021','OMEGA-INV-10-023','OMEGA-INV-10-025','OMEGA-INV-11-005','OMEGA-INV-11-012','OMEGA-INV-11-013','OMEGA-INV-11-023','OMEGA-INV-11-027','OMEGA-INV-11-036','OMEGA-INV-11-038','OMEGA-INV-12-003','OMEGA-INV-12-026','OMEGA-INV-12-031','OMEGA-S43-019','OMEGA-S43-020','OMEGA-S43-023','OMEGA-S43-028','OMEGA-S43-029','OMEGA-S43-030','OMEGA-S43-031','OMEGA-S43-032','OMEGA-S43-033','OMEGA-S43-034','OMEGA-S43-035','OMEGA-S43-061','OMEGA-S43-067'}
for r in entries:
    if r['id'] in core_ids:
        r['implementation_refs']=['ManagerServer/Core/MandiInventoryGuard.cs','ManagerServer/Core/MandiCommitmentGuard.cs','ManagerServer/HttpHandlers/Businesses/Business/SalesOrders/SalesOrders.cs']
        r['test_refs']=['MandiTests/InventoryCommitments/Program.cs']
        r['verification_state']='partial_source_changed_csharp_not_executed'
result={'schema_version':1,'source':str(source.relative_to(root)),'source_sha256':hashlib.sha256(raw).hexdigest(),'count_definition':'One record per nonempty nonheading source line (includes examples, prose, requirements and acceptance); not a deduplicated atomic feature count.','counts':{'modules':len(module_names),'functional_module_bullets':sum(bullets.values()),'functional_module_numbered':sum(1 for r in entries if r['module'] and r['kind']=='numbered'),'functional_module_list_total':sum(1 for r in entries if r['module'] and r['kind'] in ('bullet','numbered')),'acceptance_numbered':len(acceptance),'source_records':len(entries)},'modules':[{'id':m,'name':name,'literal_bullet_count':bullets.get(m,0)} for m,name in module_names.items()],'acceptance_ids':acceptance,'entries':entries}
out=root/'Documentation/MANDI-REQUIREMENTS-REGISTER.json'
encoded=json.dumps(result,ensure_ascii=False,indent=2)+'\n'
if '--check' in sys.argv:
    assert out.read_text(encoding='utf-8')==encoded,'Register out of sync with source or generator'
    assert len({r['id'] for r in entries})==len(entries)
    assert len(module_names)==32 and len(acceptance)==100
    print('PASS literal coverage, unique IDs, 32 modules, 100 acceptance scenarios')
else: out.write_text(encoded,encoding='utf-8')
print(json.dumps(result['counts']))
