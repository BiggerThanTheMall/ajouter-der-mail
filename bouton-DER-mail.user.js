// ==UserScript==
// @name         Modulr - Liaison DER 2026 Popup Exacte
// @namespace    http://tampermonkey.net/
// @version      8.5
// @description  Ajoute le DER vérifié depuis le dossier LTOA et contrôle sa présence dans les pièces jointes.
// @author       le goat
// @match        https://courtage.modulr.fr/fr/scripts/documents/documents_send.php*
// @grant        none
// @updateURL    https://raw.githubusercontent.com/BiggerThanTheMall/ajouter-der-mail/main/bouton-DER-mail.user.js
// @downloadURL  https://raw.githubusercontent.com/BiggerThanTheMall/ajouter-der-mail/main/bouton-DER-mail.user.js
// ==/UserScript==

(function() {
    'use strict';

    const opener = '#form_document .email_attachment_drop_buttons button[data-callback="Modulr.SentEmail.Attachment.OpenFolderPopup"]';
    const selector = '#pop_up form[data-callback="Modulr.SentEmail.Attachment.AddAttachmentFromFolder"]';
    const unique = (root, sel) => {
        const nodes = root.querySelectorAll(sel);
        return nodes.length === 1 ? nodes[0] : null;
    };
    const isDer = s => /\bDER[\s_.-]*2026\b/i.test(s) && /\bpdf\b/i.test(s);
    function attachmentsList() {
        const area=unique(document,'#form_document #docs_list');
        if (!area) return null;
        // La commande fait partie de la zone de dépôt. Seule la liste de fichiers fait foi.
        const list=unique(area,'#attachments_list');
        if (list) return list;
        return area.querySelector('.email_attachment_drop_buttons,#btn-der-2026-sequence') ? null : area;
    }
    const attached = () => {
        const list = attachmentsList();
        return !!list && (/\bDER[\s_.-]*2026\b/i.test(list.textContent) ||
            [...list.querySelectorAll('[title]')].some(n => isDer(n.title)));
    };
    let busy = false, uncertain = false;
    function waitFor(read) {
        return new Promise((resolve,reject) => {
            const start = Date.now();
            function tick() {
                let value;
                try { value = read(); } catch (reason) { reject(reason); return; }
                if (value) resolve(value);
                else if (Date.now()-start > 5000) reject(new Error('Délai dépassé'));
                else setTimeout(tick,100);
            }
            tick();
        });
    }
    async function choose(list, field, labelOK, current) {
        const label = field.closest('label.ms-label');
        const wrapper = list.nextElementSibling;
        if (label) {
            if (!wrapper?.contains(label) || !labelOK(label.textContent.trim()) ||
                label.querySelectorAll('input').length !== 1) throw Error();
            if (!label.getClientRects().length) {
                const open = unique(wrapper,'button.ms-choice');
                if (!current() || !open || open.disabled) throw Error();
                open.click();
                await waitFor(() => current() && label.getClientRects().length);
            }
        }
        if (!current() || !field.isConnected || field.disabled || list.disabled) throw Error();
        if (!field.checked) (label || field).click();
    }

    async function add(btn,trigger) {
        if (busy || uncertain || attached() || document.querySelector('#pop_up form') || unique(document,opener) !== trigger) return;
        busy = btn.disabled = true;
        const list = attachmentsList();
        const check = () => btn.isConnected && trigger.isConnected && list && list === attachmentsList();
        try {
            if (!check()) throw Error();
            btn.textContent = 'Recherche du DER…';
            trigger.click();
            const popup = await waitFor(() => unique(document,selector));
            const current = () => check() && unique(document,selector) === popup;
            const folder = await waitFor(() => unique(popup,'select[name="folder_id"]'));
            const option = unique(folder,'option[value="7"]');
            if (!current() || !option || option.disabled || option.textContent.trim().toUpperCase() !== 'LTOA') throw Error();
            if (folder.value !== '7') {
                const radio = await waitFor(() => unique(popup,'input[type="radio"][name="selectItemfolder_id"][value="7"]'));
                await choose(folder, radio, label => label.toUpperCase()==='LTOA', current);
                await waitFor(() => current() && folder.value === '7');
            }
            const doc = await waitFor(() => unique(popup,'select[name="documents_ids[]"] option[value="51851"]'));
            const box = await waitFor(() => unique(popup,'input[type="checkbox"][value="51851"]'));
            const valid = () => current() && folder.isConnected && folder.value === '7' && popup.contains(doc) &&
                !doc.disabled && isDer(doc.textContent) && popup.contains(box) && !box.disabled && !attached();
            if (!valid() || [...popup.querySelectorAll('select[name="documents_ids[]"] option')].some(o => o.selected && o !== doc)) throw Error();
            const docs = doc.closest('select');
            if (!docs || docs !== unique(popup,'select[name="documents_ids[]"]')) throw Error();
            if (!box.checked) await choose(docs, box, isDer, valid);
            await waitFor(() => valid() && box.checked && doc.selected);
            const submit = unique(popup,'button[type="submit"]');
            const selected = [...popup.querySelectorAll('select[name="documents_ids[]"] option')].filter(o => o.selected);
            if (!valid() || !box.checked || selected.length !== 1 || selected[0] !== doc ||
                [...popup.querySelectorAll('input[type="checkbox"]')].some(other => other !== box && other.checked) ||
                !submit || submit.disabled || submit.closest('form') !== popup) throw Error();
            // The email form itself must never be submitted by this shortcut.
            uncertain = true;
            submit.click();
            await waitFor(() => btn.isConnected && attached());
            uncertain = false;
            btn.textContent = 'DER présent';
        } catch {
            btn.textContent = uncertain ? 'Vérifier les pièces jointes' : 'DER à vérifier';
            btn.title = 'Vérifiez le dossier LTOA et la pièce jointe dans ModulR avant de poursuivre.';
        } finally {
            busy = false;
            btn.disabled = uncertain || attached();
        }
    }

    function mount() {
        const trigger = unique(document,opener);
        const old = document.getElementById('btn-der-2026-sequence');
        if (old && old.nextElementSibling === trigger && trigger && attachmentsList()) {
            if (!busy && !uncertain) {
                const present = attached();
                if (old.disabled !== present) old.disabled = present;
                if (present && old.textContent !== 'DER présent') old.textContent = 'DER présent';
                if (!present && old.textContent === 'DER présent') old.textContent = 'Ajouter le DER 2026';
            }
            return;
        }
        old?.remove();
        if (!trigger || !attachmentsList()) return;
        const btn = document.createElement('button');
        btn.id = 'btn-der-2026-sequence';
        btn.type = 'button';
        btn.className = 'ui_button';
        btn.title = 'Ajouter le document d’entrée en relation 2026';
        btn.textContent = 'Ajouter le DER 2026';
        btn.style.cssText='max-width:100%;margin-inline-end:8px;white-space:normal';
        btn.disabled = busy || uncertain || attached();
        btn.onclick = e => { e.preventDefault(); e.stopPropagation(); add(btn,trigger); };
        trigger.before(btn);
    }
    new MutationObserver(mount).observe(document.body,{childList:true,subtree:true});
    mount();
})();
