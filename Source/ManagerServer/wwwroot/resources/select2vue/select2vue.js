/* Native localization bridge. */
function mandiText(key, fallback) { return (typeof window !== 'undefined' && window.mandiNativeStrings && window.mandiNativeStrings[key]) || fallback; }
Vue.component("select2", {
    props: ['value', 'multiple', 'autocompleteFilter', 'autocompleteSubtext', 'width', 'autocompleteUrl', 'autocompleteOnChange', 'noMatchesText', 'searchingText', 'placeholder', 'mandiStock', 'mandiVisual', 'mandiStockMode', 'mandiLocation', 'mandiContext', 'mandiLine'],
    data: function () {
        return {
            data: []
        }
    },
    template: "<input type='hidden' />",
    mounted: function () {
        var vm = this;
        this.data = this.value;
        if (vm.mandiVisual === 'true') mandiInstallVisualStyles();
        $(this.$el)
            // init select2
            .select2({
                allowClear: true,
                dropdownAutoWidth: true,
                dropdownCssClass: vm.mandiVisual === 'true' ? 'mandi-visual-select' : '',
                placeholder: this.placeholder,
                multiple: (this.multiple == 'true' ? true : false),
                id: 'Key',
                formatResult: function (item) {
                    if (vm.mandiVisual === 'true') return mandiVisualResult(item, vm);
                    var output = item.UniqueName;
                    if (vm.autocompleteSubtext && item[vm.autocompleteSubtext] != null) output = '<div class="flex justify-between items-center gap-3"><div>' + output + '</div><div class="opacity-50">' + item[vm.autocompleteSubtext].UniqueName + '</div></div>';
                    if (vm.mandiStock === 'true' && item.MandiAvailable != null) {
                        var color = item.disabled ? '#64748b' : '#15803d';
                        var limit = vm.mandiContext ? vm.mandiContext.limit(item, vm.mandiLine) : null;
                        var remaining = limit && limit.kind === 'stock' ? limit.max : mandiText("MandiUnverified","Unverified");
                        var details = $('<div>').css({'min-width':'0','flex':'1'}).append($('<div>').text(item.UniqueName), $('<div>').css({'color': color, 'font-size':'11px','font-weight':'bold'}).text((vm.mandiStockMode === 'sales-physical' ? mandiText("MandiSaleDeliveryLimit","Sales and delivery limit: ") : vm.mandiStockMode === 'physical' ? mandiText("MandiWarehouseStock","Warehouse stock: ") : mandiText("MandiOwnedStock","Owned stock: ")) + item.MandiAvailable + mandiText("MandiAvailableToAdd"," | Available to add: ") + remaining + (item.disabled ? (limit && limit.kind === 'unknown' ? mandiText("MandiUnverifiedSuffix"," — Unverified") : mandiText("MandiExhaustedSuffix"," — Exhausted")) : '')));
                        var row = $('<div>').css({'display':'flex','align-items':'center','gap':'8px','min-height':'44px'});
                        // Only the native same-origin authorized inventory image route may be used.
                        if (mandiIsInventoryImageUrl(item.MandiImageUrl)) {
                            row.append($('<img>').attr({'src':item.MandiImageUrl,'alt':'','loading':'lazy','decoding':'async'}).css({'width':'44px','height':'44px','object-fit':'contain','background':'#fff','border-radius':'5px','flex-shrink':'0'}));
                        } else {
                            row.append($('<span>').attr('aria-hidden','true').css({'width':'44px','height':'44px','display':'grid','place-items':'center','background':'#eeeae4','color':'#70695d','border-radius':'5px','flex-shrink':'0'}).text('▧'));
                        }
                        return $('<div>').append(row.append(details)).html();
                    }
                    if (vm.mandiStock === 'true' && item.MandiInventory && item.MandiAvailable == null) return $('<div>').text(item.UniqueName + mandiText("MandiUnverifiedBalanceSuffix"," — Balance unverified")).html();
                    return output;
                },
                formatSelection: function (item) { return item.UniqueName; },
                formatNoMatches: this.noMatchesText,
                formatSearching: this.searchingText,
                ajax:
                {
                    url: function () { return vm.autocompleteUrl },
                    dataType: 'json',
                    width: 'copy',
                    data: function (term, page) { return { Term: term, Page: page, Filter: vm.autocompleteFilter, MandiStock: vm.mandiStock, MandiVisual: vm.mandiVisual, MandiStockMode: vm.mandiStockMode, MandiLocation: mandiLocationKey(vm.mandiLocation), MandiDate: vm.mandiContext ? mandiDateKey(vm.mandiContext.date) : "" } },
                    results: function (data, page) {
                        if (vm.mandiContext && Array.isArray(data.results)) data.results.forEach(function(item) {
                            var limit = vm.mandiContext.limit(item, vm.mandiLine);
                            if (limit.kind !== 'none') item.disabled = limit.kind !== 'stock' || new Decimal(limit.max).lte(0);
                        });
                        return data;
                    }
                }
            })
            .select2('data', this.data)
            .trigger("change")
            .on("select2-selecting", function (event) {
                if (!vm.mandiContext) return;
                var choice = event.object || event.choice;
                if (!vm.mandiContext.canSelect(choice, vm.mandiLine)) {
                    event.preventDefault();
                    mandiNotice(this, mandiText("MandiItemUnavailableQty","This item is not available in this quantity in the current document."));
                }
            })
            // Also check change events that did not originate in dropdown selection.
            .on("change", function () {
                var next = $(this).select2('data');
                var priorQty = vm.mandiLine && vm.mandiLine.Qty;
                if (vm.mandiContext && next && !vm.mandiContext.canSelect(next, vm.mandiLine)) {
                    $(this).select2('data', vm.data);
                    mandiNotice(this, mandiText("MandiItemUnavailableQty","This item is not available in this quantity in the current document."));
                    return;
                }
                var limit = vm.mandiContext && vm.mandiContext.limit(next, vm.mandiLine);
                vm.data = next;
                vm.$emit("input", vm.data);
                vm.autocompleteOnChange(vm.data);
                mandiNotice(this, '');
                // Manager can set a default Qty when selecting an item. Never accept a default above the limit.
                if (limit && limit.kind === 'stock' && !mandiQtyAllowed(vm.mandiLine.Qty, limit)) {
                    vm.mandiLine.Qty = priorQty != null && mandiQtyAllowed(priorQty, limit) ? priorQty : null;
                    mandiNotice(this, mandiText("MandiDefaultQtyExceeds","Default quantity exceeds availability — enter a quantity within the limit: ") + limit.max);
                }
            });        
    },
    watch: {
        mandiContext: function () {
            // A previously opened list must not retain stale selectable rows.
            if (this.mandiStock === 'true') $(this.$el).select2('close');
        },
        value: function (value) {
            // update value
            if (this.data != value) {
                this.data = value;
                $(this.$el).select2('data', value);
            }
        }
    },
    destroyed: function () {
        $(this.$el)
            .off()
            .select2("destroy");
    }
});

Vue.component("input-decimal", {
    props: ['value', 'groupSeparator', 'decimalSeparator', 'minWidth', 'nullable', 'placeholder', 'mandiContext', 'mandiLine'],
    data: function () {
        return {
            number: null
        }
    },
    template: "<input type='text' class='form-control field-sizing-content' style='text-align: right; min-inline-size: 10ch' />",
    mounted: function () {
        var vm = this;
        this.number = this.value;
        if (this.nullable == 'true') {
            if (this.number != null) this.$el.value = this.number.toString().replace('.', decimalSeparator);
        }
        else {
            if (this.number != 0) this.$el.value = this.number.toString().replace('.', decimalSeparator);
            this.$el.placeholder = this.placeholder;
        }
        this.$el.style.minWidth = this.minWidth;
        $(this.$el).on('input', function () {
            var text = $(this).val() || '';
            text = text.replaceAll(vm.groupSeparator, '');
            text = text.replaceAll(vm.decimalSeparator, '.');
            text = text.replaceAll(' ', '');
            if (text.length == 0) {
                mandiMarkRejected(this, false);
                mandiNotice(this, '');
                if (vm.nullable == 'true') {
                    vm.number = null;
                    vm.$emit('input', null);
                }
                else {
                    vm.number = 0;
                    vm.$emit('input', 0);
                }
            }
            else {
                try { var parsedNumber = new Mexp().eval(text); } catch (e) { }
                if (typeof parsedNumber != 'number' || !Number.isFinite(parsedNumber)) {
                    $(this).parent().addClass('has-error');
                    if (vm.mandiContext && vm.mandiLine) {
                        mandiMarkRejected(this, true);
                        mandiNotice(this, mandiText("MandiValidNumber","Enter a valid numeric quantity."));
                    }
                }
                else {
                    var candidate = text.includes('*') || text.includes('/') || text.includes('+') || text.includes('-')
                        ? (parsedNumber.toPrecision(14) * 1) : parseFloat(text);
                    // Read the current computed root context, not a prop waiting for Vue's render tick.
                    var context = vm.mandiContext && ((vm.$root && vm.$root.mandiContext) || vm.mandiContext);
                    var limit = context && vm.mandiLine && context.limit(vm.mandiLine[context.field], vm.mandiLine);
                    if (limit && !mandiQtyAllowed(candidate, limit)) {
                        // Reject the attempted edit immediately, including the visible input.
                        // Keep the rejection marker until the user explicitly enters a valid value;
                        // never silently save the restored previous quantity after a rejected edit.
                        this.value = vm.number == null || !mandiQtyAllowed(vm.number, limit)
                            ? '' : String(vm.number).replace('.', vm.decimalSeparator);
                        mandiMarkRejected(this, true);
                        mandiNotice(this, limit.kind === 'unknown' ? mandiText("MandiReselectItem","Reselect the item to refresh its balance.") : mandiText("MandiRejectedQty","Rejected quantity ") + candidate + mandiText("MandiAvailableLimit"," | Available limit: ") + limit.max + mandiText("MandiEnterQtyBeforeSave"," — Enter a valid quantity before saving."));
                        return;
                    }
                    mandiMarkRejected(this, false);
                    mandiNotice(this, '');
                    vm.number = candidate;
                    vm.$emit('input', vm.number);
                    $(this).parent().removeClass('has-error');
                }
            }
        });        
    },
    watch: {
        value: function (value) {
            if (this.number != value) {
                mandiMarkRejected(this.$el, false);
                mandiNotice(this.$el, '');
                // update value
                this.number = value;
                $(this.$el).val((this.number == 0 || this.number == null) ? '' : this.number.toString().replace('.', decimalSeparator))
            }
        }
    }
});

Vue.component("liquid-editor", {
    props: ['value'],
    template: "<div />",
    mounted: function () {
        var vm = this;
        var editor = ace.edit(this.$el);
        editor.getSession().setUseWorker(false);
        editor.getSession().setMode('ace/mode/liquid');
        editor.setOption("displayIndentGuides", false);
        if (this.value) editor.setValue(this.value, -1);
        editor.on('blur', function (e) { vm.$emit('input', editor.getValue()) });
    }
});

Vue.component("html-editor", {
    props: ['value'],
    template: "<div />",
    mounted: function () {
        var vm = this;
        var editor = ace.edit(this.$el);
        editor.getSession().setUseWorker(false);
        editor.getSession().setMode('ace/mode/html');
        editor.setOption("displayIndentGuides", false);
        if (this.value) editor.setValue(this.value, -1);
        editor.on('blur', function (e) { vm.$emit('input', editor.getValue()) });
    }
});

Vue.component("javascript-editor", {
    props: ['value'],
    template: "<div />",
    mounted: function () {
        var vm = this;
        var editor = ace.edit(this.$el);
        editor.getSession().setUseWorker(false);
        editor.getSession().setMode('ace/mode/javascript');
        editor.setOption("displayIndentGuides", false);
        if (this.value) editor.setValue(this.value, -1);
        editor.on('blur', function (e) { vm.$emit('input', editor.getValue()) });
    }
});

function format(html) {
    var tab = '';
    var result = '';
    var indent = '';

    html.split(/>\s*</).forEach(function (element) {
        if (element.match(/^\/\w/)) {
            indent = indent.substring(tab.length);
        }

        result += indent + '<' + element + '>\r\n';

        if (element.match(/^<?\w[^>]*[^\/]$/) && !element.startsWith('input')) {
            indent += tab;
        }
    });

    return result.substring(1, result.length - 3);
}

if (!Number.prototype.getDecimals) {
    Number.prototype.getDecimals = function () {
        var num = parseFloat(this.toFixed(10));
        var match = ('' + num).match(/(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/);
        if (!match)
            return 0;
        return Math.max(0, (match[1] ? match[1].length : 0) - (match[2] ? +match[2] : 0));
    }
}

String.prototype.replaceAll = function (target, replacement) {
    return this.split(target).join(replacement);
};
// Advisory selection snapshots only; server remains the final posting authority.
function mandiLocationKey(location) {
    return String(location && location.Key || '00000000-0000-0000-0000-000000000000').toLowerCase();
}
function mandiStockSummaries(lines, itemField, location, mode, date) {
    lines = Array.isArray(lines) ? lines : [];
    mode = mode || 'owned';
    const warehouse = mode !== 'owned';
    const locationKey = mandiLocationKey(location);
    const locationName = location && (location.UniqueName || location.Name) || mandiText("MandiNoLocation","No specific location");
    const scope = warehouse ? mandiText("MandiWarehousePrefix","Warehouse: ") + locationName : mandiText("MandiOwnedCompany","Company total (owned stock)");
    const groups = new Map();
    const result = lines.map(() => ({ balance: '', warning: '' }));
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const item = line && line[itemField];
        if (!item || !item.Key) continue;
        const key = String(item.Key).toLowerCase();
        if (!groups.has(key)) groups.set(key, { indexes: [], total: new Decimal(0), stock: null, stale: false, invalid: false });
        const group = groups.get(key);
        group.indexes.push(i);
        try {
            const qty = new Decimal(line.Qty == null ? 0 : line.Qty);
            if (qty.gt(0)) group.total = group.total.plus(qty);
            if (item.MandiAvailable == null) continue;
            const snapshotMode = item.MandiMode || (item.MandiLocation ? 'physical' : 'owned');
            if ((date != null && mandiDateKey(item.MandiDate) !== mandiDateKey(date)) || snapshotMode !== mode || (warehouse && String(item.MandiLocation || '').toLowerCase() !== locationKey)) {
                group.stale = true; continue;
            }
            const stock = new Decimal(item.MandiAvailable);
            // Never overstate availability when repeated selections have different snapshots.
            if (group.stock === null || stock.lt(group.stock)) group.stock = stock;
        } catch (_) { group.invalid = true; }
    }
    for (const group of groups.values()) {
        let balance = '', warning = '';
        if (group.invalid) {
            warning = mandiText("MandiQtyCalculationFailed","Could not calculate the quantity — check the inputs.");
        } else if (group.stale) {
            warning = mandiText("MandiContextChanged","Warehouse, operation or date changed — reselect affected items to refresh balances.");
        } else if (group.stock !== null) {
            const projected = group.stock.minus(group.total);
            const label = mode === 'sales-physical' ? mandiText("MandiSaleDeliveryLabel","Sales and delivery limit") : warehouse ? mandiText("MandiWarehouseStockLabel","Warehouse stock") : mandiText("MandiOwnedStockLabel","Owned stock");
            balance = scope + ' | ' + label + ': ' + group.stock + mandiText("MandiTotalRequested"," | Total requested: ") + group.total + mandiText("MandiProjectedBalance"," | Projected balance: ") + projected;
            if (projected.lt(0)) {
                balance += mandiText("MandiShortageZero"," | Available to add: 0 | Shortage: ") + projected.negated();
                warning = mandiText("MandiInsufficientQty","Insufficient quantity — reduce the total requested.");
            } else {
                balance += mandiText("MandiAvailableToAdd"," | Available to add: ") + projected;
            }
        }
        for (const index of group.indexes) result[index] = { balance, warning };
    }
    return result;
}

// V0.6.5: local document allocation index, not an accounting ledger or a reservation.
function mandiDateKey(value) {
    var m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(value || ''));
    return m ? m[1] + '-' + Number(m[2]) + '-' + Number(m[3]) : '';
}
function mandiItemKey(item) { return String(item && item.Key || '').toLowerCase(); }
function mandiPositiveQty(value) {
    var q = new Decimal(value == null || value === '' ? 0 : value);
    return q.gt(0) ? q : new Decimal(0);
}
function mandiAllocationIndex(lines, field, lineAllocations) {
    var index = new Map();
    for (var line of (lines || [])) {
        var key = mandiItemKey(line && line[field]);
        if (!key) continue;
        try {
            var old = index.get(key);
            if (old === null) continue;
            var quantity = mandiPositiveQty(line.Qty);
            if (lineAllocations) lineAllocations.set(line, {key:key, qty:quantity});
            index.set(key, (old || new Decimal(0)).plus(quantity));
        } catch (_) { index.set(key, null); }
    }
    return index;
}
function mandiCreateContext(lines, field, mode, location, date) {
    // The amount excluded from this line must be from the same snapshot as the index.
    var lineAllocations = new Map();
    var index = mandiAllocationIndex(lines, field, lineAllocations);
    var context = {field:field, mode:mode, location:location, date:date};
    var snapshots = new Map();
    function matches(item) { return item && item.MandiAvailable != null && item.MandiMode === mode && (mode === 'owned' || mandiLocationKey(location) === String(item.MandiLocation || '').toLowerCase()) && !!mandiDateKey(date) && mandiDateKey(item.MandiDate) === mandiDateKey(date); }
    for (var row of (lines || [])) {
        var selected = row && row[field];
        if (!matches(selected)) continue;
        try {
            var k = mandiItemKey(selected), available = new Decimal(selected.MandiAvailable), old = snapshots.get(k);
            if (!old || available.lt(old)) snapshots.set(k, available);
        } catch (_) {}
    }
    context.limit = function(item, line) {
        if (!item || (!item.MandiInventory && item.MandiAvailable == null)) return {kind:'none'};
        if (item.MandiAvailable == null || item.MandiMode !== mode ||
            (mode !== 'owned' && mandiLocationKey(location) !== String(item.MandiLocation || '').toLowerCase()) ||
            !mandiDateKey(date) || mandiDateKey(item.MandiDate) !== mandiDateKey(date)) return {kind:'unknown'};
        try {
            var key = mandiItemKey(item), total = index.get(key);
            if (total === null) return {kind:'unknown'};
            total = total || new Decimal(0);
            var allocation = lineAllocations.get(line);
            if (allocation && allocation.key === key) total = total.minus(allocation.qty);
            var stock = new Decimal(item.MandiAvailable);
            var previous = snapshots.get(key);
            if (previous && previous.lt(stock)) stock = previous;
            var max = stock.minus(total);
            return {kind:'stock', max: (max.gt(0) ? max : new Decimal(0)).toString()};
        } catch (_) { return {kind:'unknown'}; }
    };
    context.canSelect = function(item,line) {
        var limit = context.limit(item,line);
        return limit.kind === 'none' || (limit.kind === 'stock' && new Decimal(limit.max).gt(0) && mandiQtyAllowed(line && line.Qty,limit));
    };
    context.canCopy = function(line) {
        var limit = context.limit(line && line[field],line);
        if (limit.kind === 'none') return true;
        try { return limit.kind === 'stock' && new Decimal(limit.max).gt(0) && mandiQtyAllowed(mandiPositiveQty(line.Qty).times(2),limit); }
        catch (_) {return false;}
    };
    context.copyWarning = function() { window.alert(mandiText("MandiCannotCopyLine","Cannot duplicate this line — stock is insufficient or needs refreshing.")); };
    return context;
}
function mandiQtyAllowed(value,limit) {
    if (!limit || limit.kind === 'none') return true;
    try {
        var q = new Decimal(value == null || value === '' ? 0 : value);
        return q.gte(0) && (q.eq(0) || (limit.kind === 'stock' && q.lte(new Decimal(limit.max))));
    } catch (_) { return false; }
}
// UI-only rejection state: never serialized into the financial model.
function mandiMarkRejected(element, rejected) {
    if (!element || typeof element.setAttribute !== 'function') return;
    if (rejected) {
        element.setAttribute('data-mandi-rejected', 'true');
        element.setAttribute('aria-invalid', 'true');
        element.style.borderColor = '#dc2626';
    } else if (element.hasAttribute('data-mandi-rejected')) {
        element.removeAttribute('data-mandi-rejected');
        element.removeAttribute('aria-invalid');
        element.style.borderColor = '';
    }
}
function mandiNotice(element,message) {
    var node = $(element), old = node.data('mandiNotice');
    if (old) { old.remove(); node.removeData('mandiNotice'); }
    if (!message) return;
    var host = node.closest('.grid-cols-subgrid');
    if (!host.length) host = node.closest('td');
    if (!host.length) host = node.parent();
    var note = $('<div role="status" class="mandi-inline-notice">').css({'color':'#991b1b','font-size':'11px','white-space':'normal','line-height':'1.4','margin-top':'4px','display':'block','text-align':'right','max-width':'100%','grid-column':'1 / -1','padding':'3px 8px','background':'#fef2f2','border-inline-start':'3px solid #dc2626'}).text(message);
    if (host.length) host.append(note); else node.after(note);
    node.data('mandiNotice',note);
}

// Preview only; no ledger or saved document changes. Actual posting still uses Manager's guard.
function mandiProductionPreview(model, requested) {
    var oldOutput = new Decimal(model.Qty), nextOutput = new Decimal(requested);
    if (oldOutput.lte(0) || nextOutput.lte(0)) throw Error(mandiText("MandiPositiveProduction","Enter current and new production quantities greater than zero."));
    if (!mandiItemKey(model.FinishedInventoryItem)) throw Error(mandiText("MandiChooseFinished","Select the finished item first."));
    function exactNumber(d) {
        var n = Number(d.toString());
        if (!Number.isFinite(n) || !new Decimal(n).eq(d)) throw Error(mandiText("MandiQtyPrecision","Quantity exceeds input precision."));
        return n;
    }
    var output = exactNumber(nextOutput), lines = [], changes = [];
    var source = model.BillOfMaterials || [];
    for (var i=0;i<source.length;i++) {
        var line=source[i], item=line.BillOfMaterials, q=new Decimal(line.Qty || 0);
        if (q.lt(0)) throw Error(mandiText("MandiInvalidMaterialQty","Invalid raw material quantity."));
        if (!mandiItemKey(item)) {
            if (q.gt(0)) throw Error(mandiText("MandiChooseMaterial","Select the raw material first."));
            lines.push(Object.assign({},line)); continue;
        }
        if (mandiItemKey(item) === mandiItemKey(model.FinishedInventoryItem)) throw Error(mandiText("MandiSelfConsumingProduction","Cannot scale an order that consumes its own finished item."));
        if (q.lte(0)) throw Error(mandiText("MandiPositiveMaterial","Raw material quantity must be greater than zero."));
        var scaled=q.times(nextOutput).div(oldOutput).toDecimalPlaces(6, Decimal.ROUND_HALF_UP);
        if (scaled.lte(0)) throw Error(mandiText("MandiRoundedZero","Material quantity became zero after rounding."));
        var value=exactNumber(scaled);
        lines.push(Object.assign({},line,{Qty:value}));
        changes.push({index:i,name:item.UniqueName || item.Name || mandiItemKey(item),from:q.toString(),to:scaled.toString()});
    }
    if (!changes.length) throw Error(mandiText("MandiAddMaterials","Add raw materials before scaling."));
    var ctx=mandiCreateContext(lines,'BillOfMaterials','physical',model.InventoryLocation,model.Date);
    for (var row of lines) {
        if (!mandiItemKey(row.BillOfMaterials)) continue;
        var limit=ctx.limit(row.BillOfMaterials,row);
        if (limit.kind !== 'stock') throw Error(mandiText("MandiRefreshMaterials","Reselect materials to refresh warehouse stock and date before scaling."));
        if (!mandiQtyAllowed(row.Qty,limit)) throw Error(mandiText("MandiMaterialInsufficient","Insufficient stock for material: ")+(row.BillOfMaterials.UniqueName || mandiItemKey(row.BillOfMaterials))+mandiText("MandiLineLimit"," | Available limit for this line: ")+limit.max);
    }
    return {output:output,changes:changes};
}
function mandiProductionScale(model) {
    if (document.querySelector('#v-model-form [data-mandi-rejected="true"]')) { window.alert(mandiText("MandiCorrectRejected","Correct the rejected quantity first.")); return; }
    var requested=window.prompt(mandiText("MandiNewProductionQty","New production quantity (use a decimal point):"),String(model.Qty || ''));
    if (requested == null) return;
    try {
        var preview=mandiProductionPreview(model,requested);
        var details=preview.changes.map(function(x){return x.name+': '+x.from+' ← '+x.to;}).join('\n');
        if (!window.confirm(mandiText("MandiProductionQtyPrefix","Production quantity: ")+model.Qty+' ← '+preview.output+'\n'+details+'\n'+mandiText("MandiConfirmScaling","Rounded to 6 decimal places. Additional expenses are unchanged. Apply?"))) return;
        // Validate all lines first; only then apply to the editable new form.
        for (var change of preview.changes) model.BillOfMaterials[change.index].Qty=Number(change.to);
        model.Qty=preview.output;
    } catch(e) { window.alert(e.message || mandiText("MandiScaleFailed","Could not scale production.")); }
}

// ITEM03: reject absolute, protocol-relative or non-inventory image addresses.
function mandiIsInventoryImageUrl(value) {
    return typeof value === 'string' && /^\/?inventory-items\?[^\s#]+&Image=[0-9a-f-]{36}&Timestamp=\d+$/i.test(value);
}

// Exact finite-decimal conversion within the native form's numeric transport precision.
function mandiPackageDecimal(value) {
    var s = String(value == null ? '' : value).trim().replace(/[٠-٩]/g, c => String(c.charCodeAt(0)-0x660)).replace(/[۰-۹]/g, c => String(c.charCodeAt(0)-0x6f0)).replace('٫','.');
    var m = /^(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(s);
    if (!m || s.length > 40) throw Error(mandiText("MandiPositiveNumber","Enter a valid positive number using a decimal point."));
    var exponent = Number(m[3] || 0);
    if (!Number.isInteger(exponent) || Math.abs(exponent)>24) throw Error(mandiText("MandiPrecisionRange","The number exceeds the precision range."));
    var n = BigInt(m[1]+(m[2]||'')), scale=(m[2]||'').length-exponent;
    if (scale<0) { n*=10n**BigInt(-scale);scale=0; }
    while (scale>0 && n%10n===0n) {n/=10n;scale--;}
    if (n<=0n || scale>12 || n.toString().length>12) throw Error(mandiText("MandiPositivePrecision","Quantity must be positive, with at most 12 digits and 12 decimal places."));
    return {n,scale};
}
function mandiPackageNumeric(n,scale) {
    while(scale>0 && n%10n===0n){n/=10n;scale--;}
    if(n<=0n || scale>12 || n.toString().length>12) throw Error(mandiText("MandiResultPrecision","Result exceeds allowed precision; use the base unit."));
    var s=n.toString().padStart(scale+1,'0');
    if(scale) s=s.slice(0,-scale)+'.'+s.slice(-scale);
    return Number(s);
}
function mandiPackageConvert(quantity,factor) {
    var q=mandiPackageDecimal(quantity), f=mandiPackageDecimal(factor);
    return {quantity:mandiPackageNumeric(q.n,q.scale),factor:mandiPackageNumeric(f.n,f.scale),base:mandiPackageNumeric(q.n*f.n,q.scale+f.scale)};
}
function mandiApplyPackaging(line,unit,quantity,context) {
    if(!line || !line.Item || !line.Item.Key || !unit || !String(unit.MandiUnitName||'').trim() || !String(line.Item.UnitName||'').trim()) throw Error(mandiText("MandiChooseItemPackaging","Choose the item and packaging unit first."));
    var valid = (line.Item.MandiPackagingUnits||[]).some(x=>x===unit || (x && x.MandiUnitName===unit.MandiUnitName && String(x.MandiFactor)===String(unit.MandiFactor)));
    if(!valid) throw Error(mandiText("MandiPackagingNotRegistered","Packaging unit is not registered for this item."));
    var converted=mandiPackageConvert(quantity,unit.MandiFactor);
    if(context && !mandiQtyAllowed(converted.base,context.limit(line.Item,line))) throw Error(mandiText("MandiConvertedQtyExceeds","Converted quantity exceeds availability or requires a balance refresh."));
    // All checks before any mutation. Native per-base-unit price is intentionally unchanged.
    line.Qty=converted.base;
    line.MandiPackageName=String(unit.MandiUnitName).trim();
    line.MandiPackageFactor=converted.factor;
    line.MandiPackageQuantity=converted.quantity;
    line.MandiPackageBaseUnit=String(line.Item.UnitName).trim();
    line.MandiPackageItemKey=String(line.Item.Key);
    return converted;
}
Vue.component('mandi-packaging-line',{
    props:['line','context'],
    data:function(){return {open:false,selected:'',quantity:'1',error:''};},
    computed:{units:function(){return (this.line.Item && this.line.Item.MandiPackagingUnits || []).filter(x=>x && x.MandiUnitName && x.MandiFactor>0);},
      stale:function(){if(!this.line.MandiPackageName)return false;try{return mandiPackageConvert(this.line.MandiPackageQuantity,this.line.MandiPackageFactor).base!==Number(this.line.Qty) || !this.line.Item || mandiItemKey(this.line.Item)!==String(this.line.MandiPackageItemKey||'').toLowerCase() || this.line.MandiPackageBaseUnit!==String(this.line.Item.UnitName||'').trim();}catch(_){return true;}}},
    methods:{apply:function(){try{var context=this.context && ((this.$root && this.$root.mandiContext)||this.context);mandiApplyPackaging(this.line,this.units[Number(this.selected)],this.quantity,context);this.error='';this.open=false;}catch(e){this.error=e.message;}},
      clear:function(){this.line.MandiPackageName=null;this.line.MandiPackageFactor=null;this.line.MandiPackageQuantity=null;this.line.MandiPackageBaseUnit=null;this.line.MandiPackageItemKey=null;this.open=false;this.error='';}},
    watch:{line:function(){this.open=false;this.selected='';this.error='';},'line.Item':function(next,prev){if(mandiItemKey(next)!==mandiItemKey(prev)){this.open=false;this.selected='';this.error='';}}},
    template:`<div :data-mandi-rejected="error || stale ? 'true' : null" tabindex="-1" style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;font-size:12px;direction:inherit">
      <button v-if="units.length" type="button" class="btn btn-outline" @click="open=!open;error=''">${mandiText("MandiPackagingUnit","Packaging unit")}</button>
      <span v-if="line.MandiPackageName">{{line.MandiPackageQuantity}} {{line.MandiPackageName}} × {{line.MandiPackageFactor}} {{line.MandiPackageBaseUnit}}${mandiText("MandiPriceBaseUnit"," — Price per base unit")}</span>
      <button v-if="line.MandiPackageName" type="button" class="btn btn-outline" @click="clear">${mandiText("MandiRemoveConversion","Remove conversion")}</button>
      <template v-if="open"><select class="form-control" style="width:auto" v-model="selected"><option disabled value="">${mandiText("MandiChooseUnit","Choose unit")}</option><option v-for="(u,i) in units" :key="i" :value="String(i)">{{u.MandiUnitName}} = {{u.MandiFactor}} {{line.Item.UnitName}}</option></select><input class="form-control" style="width:90px" inputmode="decimal" v-model="quantity" aria-label="${mandiText("MandiPackagingQuantity","Package quantity")}"><button type="button" class="btn btn-outline" :disabled="selected===''" @click="apply">${mandiText("MandiApply","Apply")}</button></template>
      <span v-if="error" role="alert" style="color:#991b1b">{{error}}</span><span v-if="stale" role="alert" style="color:#991b1b">${mandiText("MandiQuantityChanged","Quantity changed: reapply or remove the conversion before saving.")}</span>
    </div>`
});

// VISUAL01: reuse the native Select2 results, selection events, paging and keyboard handling.
// Never post a movement or bypass the quantity guard when tapping a card.
function mandiVisualStatus(item, context, line, mode) {
    if (!context) return {text:mandiText("MandiChooseItemUnitQty","Choose item, then unit and quantity"), disabled:!!item.disabled};
    var limit = context.limit(item, line);
    if (limit.kind === 'none') return {text:mandiText("MandiNonInventoryItem","Non-inventory item"), disabled:!!item.disabled};
    if (limit.kind !== 'stock') return {text:mandiText("MandiBalanceUnverified","Balance unverified"), disabled:true};
    var disabled = !!item.disabled || new Decimal(limit.max).lte(0);
    var label = mode === 'physical' ? mandiText("MandiWarehouseLimit","Warehouse limit: ") : mode === 'sales-physical' ? mandiText("MandiSaleDeliveryLimit","Sales and delivery limit: ") : mandiText("MandiOwnershipLimit","Ownership limit: ");
    return {text:label+limit.max+(item.UnitName ? ' '+item.UnitName : ''),disabled:disabled};
}
function mandiVisualResult(item, vm) {
    var context = (vm.$root && vm.$root.mandiContext) || vm.mandiContext;
    var state = mandiVisualStatus(item, context, vm.mandiLine, vm.mandiStockMode);
    var card = $('<div class="mandi-pick-card">').attr('style','width:100%;min-width:0;max-width:100%;box-sizing:border-box;overflow:hidden');
    if (mandiIsInventoryImageUrl(item.MandiImageUrl)) {
        var picture = $('<img>').attr({src:item.MandiImageUrl,alt:mandiText("MandiItemImage","Item image"),loading:'lazy',decoding:'async',width:'112',height:'80'}).attr('style','display:block!important;width:112px!important;height:80px!important;max-width:100%!important;max-height:80px!important;object-fit:contain!important;flex:none!important;');
        card.append(picture);
    } else card.append($('<span class="mandi-pick-placeholder">').text(mandiText("MandiNoImage","No image")));
    card.append($('<strong>').text(item.UniqueName || item.Name || ''));
    if (item.ItemCode) card.append($('<small>').text(item.ItemCode));
    if (item.UnitName) card.append($('<small>').text(mandiText("MandiBaseUnitPrefix","Base unit: ")+item.UnitName));
    card.append($('<span class="mandi-pick-status">').toggleClass('mandi-pick-unavailable',state.disabled).text(state.text));
    return $('<div>').append(card).html();
}
function mandiInstallVisualStyles() {
    if (document.getElementById('mandi-visual-select-style')) return;
    var style=document.createElement('style'); style.id='mandi-visual-select-style';
    style.textContent=`.mandi-visual-select{width:min(560px,calc(100vw - 32px))!important;min-width:0!important;max-width:calc(100vw - 32px)!important;box-sizing:border-box}
.mandi-visual-select .select2-results{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(120px,100%),1fr));gap:5px;padding:6px;max-height: min(55vh,440px);direction:rtl}
.mandi-visual-select .select2-results>li{min-width:0;border:1px solid #d5cec3;border-radius:7px;overflow:hidden}
.mandi-visual-select .select2-results>li.select2-more-results,.mandi-visual-select .select2-results>li.select2-no-results,.mandi-visual-select .select2-results>li.select2-searching,.mandi-visual-select .select2-results>li.select2-ajax-error{grid-column:1/-1}
.mandi-pick-card{display:flex;flex-direction:column;align-items:center;gap:4px;text-align:center;white-space:normal;overflow-wrap:anywhere;min-height:136px;padding:5px}
.mandi-pick-card img,.mandi-pick-placeholder{width:112px!important;max-width:100%!important;height:80px!important;max-height:80px!important;object-fit:contain!important;background:#f5f1eb;border-radius:5px}
.mandi-pick-placeholder{display:grid;place-items:center;color:#73695c;font-size:11px}.mandi-pick-card strong{font-size:13px}.mandi-pick-card small,.mandi-pick-status{font-size:11px}.mandi-pick-unavailable{font-weight:bold}.mandi-visual-select .select2-result-unselectable{opacity:.65}`;
    document.head.appendChild(style);
}
