/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo } from "react";
import {
  Users,
  Plus,
  Printer,
  Edit3,
  Copy,
  Trash2,
  X,
  UserPlus,
  Check,
  Search,
  AlertTriangle,
  FileText,
  Calendar,
  Save,
  RotateCw,
  CheckCircle2,
  Percent
} from "lucide-react";
import {
  ProfilLembaga,
  JenisDaftarPenerima,
  MasterPenerima,
  DaftarPenerimaItem,
  DaftarPenerimaDoc
} from "../../types";
import {
  generateId,
  getMasterPenerimaList,
  saveMasterPenerima,
  deleteMasterPenerima,
  getDaftarPenerimaList,
  saveDaftarPenerima,
  deleteDaftarPenerima
} from "../../services/db";

interface DaftarPenerimaTabProps {
  profil: ProfilLembaga;
  tahun: string;
  sumberDana: string;
  filterSumberDana?: string;
  onCountChange?: (count: number) => void;
}

const JENIS_PRESETS: Record<
  JenisDaftarPenerima,
  { judul: string; labelKolomNama: string; badgeClass: string }
> = {
  Honorarium: {
    judul: "DAFTAR PENERIMA HONOR USTADZ",
    labelKolomNama: "Nama Ustadz",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200"
  },
  Insentif: {
    judul: "DAFTAR PENERIMA INSENTIF USTADZ",
    labelKolomNama: "Nama Ustadz",
    badgeClass: "bg-blue-50 text-blue-700 border-blue-200"
  },
  "Bantuan Transport": {
    judul: "DAFTAR PENERIMA BANTUAN TRANSPORT",
    labelKolomNama: "Nama Penerima",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200"
  },
  Lainnya: {
    judul: "DAFTAR PENERIMA DANA",
    labelKolomNama: "Nama Penerima",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200"
  }
};

const PERIODE_PRESETS = [
  "BULAN JANUARI S/D DESEMBER",
  "BULAN JANUARI S/D JUNI",
  "BULAN JULI S/D DESEMBER",
  "TAHAP 1",
  "TAHAP 2",
  "TRIWULAN I",
  "TRIWULAN II",
  "TRIWULAN III",
  "TRIWULAN IV"
];

function cleanMadinName(rawName: string): string {
  return (rawName || "")
    .replace(/^(MADRASAH DINIYAH|MADIN|MDT|MD\.?|MD)\s+/i, "")
    .replace(/["'“”‘’]/g, "")
    .trim();
}

function toTitleCase(str: string): string {
  return (str || "")
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map(w => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function extractDesa(profil: ProfilLembaga): string {
  if (profil.desa && profil.desa.trim()) return profil.desa.trim();
  const alamat = profil.alamat || "";
  const desaMatch = alamat.match(/(?:desa|ds\.?|kel\.?|kelurahan)\s+([a-zA-Z0-9\s]+?)(?:,|\.|\bkec|\bkab|$)/i);
  if (desaMatch && desaMatch[1]?.trim()) return desaMatch[1].trim();
  if (alamat.trim()) {
    const firstPart = alamat.split(",")[0].trim();
    if (firstPart) return firstPart;
  }
  return (profil.kecamatan || "").trim();
}

function formatTanggalIndo(dateStr: string): string {
  if (!dateStr) return "-";
  const parts = dateStr.split("-");
  if (parts.length === 3) {
    const y = Number(parts[0]);
    const m = Number(parts[1]) - 1;
    const d = Number(parts[2]);
    if (!Number.isNaN(y) && !Number.isNaN(m) && !Number.isNaN(d)) {
      const dt = new Date(y, m, d);
      return dt.toLocaleDateString("id-ID", {
        day: "numeric",
        month: "long",
        year: "numeric"
      });
    }
  }
  const dt = new Date(dateStr);
  if (Number.isNaN(dt.getTime())) return dateStr;
  return dt.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric"
  });
}

function formatAngka(num: number): string {
  return Math.round(num || 0).toLocaleString("id-ID");
}

function hitungDiterimakan(jumlah: number, volume: number, pphPersen: number = 0): number {
  const bruto = (Number(jumlah) || 0) * (Number(volume) || 0);
  const pph = Math.max(0, Math.min(100, Number(pphPersen) || 0));
  return Math.round(bruto * (1 - pph / 100));
}

function escapeHtml(raw: string): string {
  return String(raw || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export default function DaftarPenerimaTab({
  profil,
  tahun,
  sumberDana,
  filterSumberDana,
  onCountChange
}: DaftarPenerimaTabProps) {
  const [docs, setDocs] = useState<DaftarPenerimaDoc[]>([]);
  const [masterList, setMasterList] = useState<MasterPenerima[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [jenisFilter, setJenisFilter] = useState<string>("SEMUA");

  // Toast notification
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" } | null>(null);

  // Modals
  const [editorOpen, setEditorOpen] = useState(false);
  const [masterModalOpen, setMasterModalOpen] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<DaftarPenerimaDoc | null>(null);
  const [previewOrientation, setPreviewOrientation] = useState<"portrait" | "landscape">("portrait");
  const [deleteTarget, setDeleteTarget] = useState<DaftarPenerimaDoc | null>(null);
  const [masterDeleteTarget, setMasterDeleteTarget] = useState<MasterPenerima | null>(null);

  // Editor form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formJenis, setFormJenis] = useState<JenisDaftarPenerima>("Honorarium");
  const [formJudul, setFormJudul] = useState(JENIS_PRESETS.Honorarium.judul);
  const [formLabelKolomNama, setFormLabelKolomNama] = useState(JENIS_PRESETS.Honorarium.labelKolomNama);
  const [formPeriode, setFormPeriode] = useState(`BULAN JANUARI S/D DESEMBER`);
  const [formSumberDana, setFormSumberDana] = useState(sumberDana || "DAU");
  const [formTempatTtd, setFormTempatTtd] = useState(toTitleCase(extractDesa(profil) || profil.kecamatan || ""));
  const [formTglDokumen, setFormTglDokumen] = useState(getTodayIso());
  const [formTglLunas, setFormTglLunas] = useState(getTodayIso());
  const [formItems, setFormItems] = useState<DaftarPenerimaItem[]>([]);
  const [globalPph, setGlobalPph] = useState<string>("0");
  const [defaultNominal, setDefaultNominal] = useState<string>("300000");
  const [defaultVolume, setDefaultVolume] = useState<string>("6");
  const [formError, setFormError] = useState<string>("");

  // Master Picker inside Editor
  const [pickerOpen, setPickerOpen] = useState(false);
  const [selectedMasterIds, setSelectedMasterIds] = useState<string[]>([]);

  // Master Manager form state
  const [masterEditingId, setMasterEditingId] = useState<string | null>(null);
  const [masterNama, setMasterNama] = useState("");
  const [masterJabatan, setMasterJabatan] = useState("");
  const [masterError, setMasterError] = useState("");

  const showToast = (message: string, type: "success" | "error" = "success") => {
    setToast({ message, type });
    setTimeout(() => {
      setToast(prev => (prev?.message === message ? null : prev));
    }, 3000);
  };

  const loadData = () => {
    const loadedDocs = getDaftarPenerimaList(profil.id, tahun, filterSumberDana);
    const loadedMaster = getMasterPenerimaList(profil.id);
    setDocs(loadedDocs);
    setMasterList(loadedMaster);
    onCountChange?.(loadedDocs.length);
  };

  useEffect(() => {
    loadData();
  }, [profil.id, tahun, filterSumberDana]);

  const sumberDanaOptions = useMemo(() => {
    const opts = new Set<string>(["DAU", "BKK", "BOSDA", "Swadaya"]);
    (profil.sumberDanaOptions || []).forEach(o => opts.add(o));
    if (sumberDana) opts.add(sumberDana);
    if (formSumberDana) opts.add(formSumberDana);
    return Array.from(opts);
  }, [profil.sumberDanaOptions, sumberDana, formSumberDana]);

  const filteredDocs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return docs.filter(d => {
      if (jenisFilter !== "SEMUA" && d.jenis !== jenisFilter) return false;
      if (!q) return true;
      return (
        d.judul.toLowerCase().includes(q) ||
        d.periode.toLowerCase().includes(q) ||
        d.sumberDana.toLowerCase().includes(q) ||
        d.items.some(it => it.nama.toLowerCase().includes(q))
      );
    });
  }, [docs, searchQuery, jenisFilter]);

  const formTotal = useMemo(() => {
    return formItems.reduce((sum, it) => sum + (it.diterimakan || 0), 0);
  }, [formItems]);

  // Open Editor for New Document
  const handleOpenNew = () => {
    const today = getTodayIso();
    setEditingId(null);
    setFormJenis("Honorarium");
    setFormJudul(JENIS_PRESETS.Honorarium.judul);
    setFormLabelKolomNama(JENIS_PRESETS.Honorarium.labelKolomNama);
    setFormPeriode("BULAN JANUARI S/D DESEMBER");
    setFormSumberDana(sumberDana || profil.sumberDanaOptions?.[0] || "DAU");
    setFormTempatTtd(toTitleCase(extractDesa(profil) || profil.kecamatan || ""));
    setFormTglDokumen(today);
    setFormTglLunas(today);
    setGlobalPph("0");
    setDefaultNominal("300000");
    setDefaultVolume("6");
    setFormError("");
    setPickerOpen(false);
    setSelectedMasterIds([]);

    if (masterList.length > 0) {
      setFormItems(
        masterList.map(m => ({
          id: generateId(),
          nama: m.nama,
          jumlah: 300000,
          volume: 6,
          pphPersen: 0,
          diterimakan: 1800000
        }))
      );
    } else {
      setFormItems([
        {
          id: generateId(),
          nama: "",
          jumlah: 300000,
          volume: 6,
          pphPersen: 0,
          diterimakan: 1800000
        }
      ]);
    }
    setEditorOpen(true);
  };

  // Open Editor for Edit
  const handleOpenEdit = (doc: DaftarPenerimaDoc) => {
    setEditingId(doc.id);
    setFormJenis(doc.jenis);
    setFormJudul(doc.judul);
    setFormLabelKolomNama(doc.labelKolomNama);
    setFormPeriode(doc.periode);
    setFormSumberDana(doc.sumberDana);
    setFormTempatTtd(doc.tempatTtd);
    setFormTglDokumen(doc.tanggalDokumen);
    setFormTglLunas(doc.tanggalLunas);
    setFormItems(doc.items.map(it => ({ ...it })));
    const firstPph = doc.items[0]?.pphPersen ?? 0;
    setGlobalPph(String(firstPph));
    setFormError("");
    setPickerOpen(false);
    setSelectedMasterIds([]);
    setEditorOpen(true);
  };

  // Duplicate existing document
  const handleDuplicate = (doc: DaftarPenerimaDoc) => {
    const today = getTodayIso();
    setEditingId(null);
    setFormJenis(doc.jenis);
    setFormJudul(doc.judul);
    setFormLabelKolomNama(doc.labelKolomNama);
    setFormPeriode(doc.periode);
    setFormSumberDana(doc.sumberDana);
    setFormTempatTtd(doc.tempatTtd);
    setFormTglDokumen(today);
    setFormTglLunas(today);
    setFormItems(
      doc.items.map(it => ({
        ...it,
        id: generateId()
      }))
    );
    const firstPph = doc.items[0]?.pphPersen ?? 0;
    setGlobalPph(String(firstPph));
    setFormError("");
    setPickerOpen(false);
    setSelectedMasterIds([]);
    setEditorOpen(true);
    showToast("Dokumen disalin. Sesuaikan periode atau nominal lalu simpan.");
  };

  // Change preset jenis
  const handleSelectJenis = (jenis: JenisDaftarPenerima) => {
    const prevPreset = JENIS_PRESETS[formJenis];
    const nextPreset = JENIS_PRESETS[jenis];
    setFormJenis(jenis);
    if (!formJudul.trim() || formJudul === prevPreset.judul) {
      setFormJudul(nextPreset.judul);
    }
    if (!formLabelKolomNama.trim() || formLabelKolomNama === prevPreset.labelKolomNama) {
      setFormLabelKolomNama(nextPreset.labelKolomNama);
    }
  };

  // Row operations
  const handleAddRow = () => {
    const nom = Number(defaultNominal) || 0;
    const vol = Math.max(1, Number(defaultVolume) || 1);
    const pph = Number(globalPph) || 0;
    setFormItems(prev => [
      ...prev,
      {
        id: generateId(),
        nama: "",
        jumlah: nom,
        volume: vol,
        pphPersen: pph,
        diterimakan: hitungDiterimakan(nom, vol, pph)
      }
    ]);
  };

  const handleUpdateRow = (
    id: string,
    field: keyof DaftarPenerimaItem,
    value: string | number
  ) => {
    setFormItems(prev =>
      prev.map(it => {
        if (it.id !== id) return it;
        const updated: DaftarPenerimaItem = { ...it };
        if (field === "nama") {
          updated.nama = String(value);
        } else if (field === "jumlah") {
          updated.jumlah = Math.max(0, Number(value) || 0);
        } else if (field === "volume") {
          updated.volume = Math.max(0, Number(value) || 0);
        } else if (field === "pphPersen") {
          updated.pphPersen = Math.max(0, Math.min(100, Number(value) || 0));
        }
        updated.diterimakan = hitungDiterimakan(
          updated.jumlah,
          updated.volume,
          updated.pphPersen || 0
        );
        return updated;
      })
    );
  };

  const handleRemoveRow = (id: string) => {
    setFormItems(prev => prev.filter(it => it.id !== id));
  };

  const handleApplyGlobalPph = () => {
    const pph = Math.max(0, Math.min(100, Number(globalPph) || 0));
    setFormItems(prev =>
      prev.map(it => ({
        ...it,
        pphPersen: pph,
        diterimakan: hitungDiterimakan(it.jumlah, it.volume, pph)
      }))
    );
    showToast(`PPh 21 (${pph}%) diterapkan ke semua baris.`);
  };

  const handleApplyDefaultNominalVol = () => {
    const nom = Math.max(0, Number(defaultNominal) || 0);
    const vol = Math.max(0, Number(defaultVolume) || 0);
    setFormItems(prev =>
      prev.map(it => ({
        ...it,
        jumlah: nom,
        volume: vol,
        diterimakan: hitungDiterimakan(nom, vol, it.pphPersen || 0)
      }))
    );
    showToast("Nominal & volume diterapkan ke semua baris.");
  };

  const handleAddFromMaster = (mastersToAdd: MasterPenerima[]) => {
    if (mastersToAdd.length === 0) return;
    const nom = Math.max(0, Number(defaultNominal) || 0);
    const vol = Math.max(1, Number(defaultVolume) || 1);
    const pph = Math.max(0, Math.min(100, Number(globalPph) || 0));
    const existingNames = new Set(
      formItems.map(it => it.nama.trim().toLowerCase()).filter(Boolean)
    );
    const newItems: DaftarPenerimaItem[] = [];
    mastersToAdd.forEach(m => {
      if (!existingNames.has(m.nama.trim().toLowerCase())) {
        newItems.push({
          id: generateId(),
          nama: m.nama,
          jumlah: nom,
          volume: vol,
          pphPersen: pph,
          diterimakan: hitungDiterimakan(nom, vol, pph)
        });
        existingNames.add(m.nama.trim().toLowerCase());
      }
    });
    if (newItems.length === 0) {
      showToast("Semua nama yang dipilih sudah ada di daftar.", "error");
      return;
    }
    // Remove single blank starter row if present
    setFormItems(prev => {
      const cleaned = prev.filter(it => it.nama.trim() !== "");
      return [...cleaned, ...newItems];
    });
    setSelectedMasterIds([]);
    setPickerOpen(false);
    showToast(`${newItems.length} nama ditambahkan dari Master.`);
  };

  // Save document
  const handleSaveDoc = () => {
    setFormError("");
    if (!formJudul.trim()) {
      setFormError("Judul dokumen wajib diisi.");
      return;
    }
    if (!formPeriode.trim()) {
      setFormError("Periode wajib diisi.");
      return;
    }
    const validItems = formItems.filter(it => it.nama.trim() !== "");
    if (validItems.length === 0) {
      setFormError("Tambahkan minimal 1 penerima dengan nama yang terisi.");
      return;
    }
    const nowIso = new Date().toISOString();
    const existingDoc = editingId ? docs.find(d => d.id === editingId) : undefined;
    const normalizedItems = validItems.map(it => ({
      ...it,
      nama: it.nama.trim(),
      pphPersen: Math.max(0, Math.min(100, Number(it.pphPersen) || 0)),
      diterimakan: hitungDiterimakan(it.jumlah, it.volume, it.pphPersen || 0)
    }));
    const total = normalizedItems.reduce((sum, it) => sum + it.diterimakan, 0);

    const doc: DaftarPenerimaDoc = {
      id: editingId || generateId(),
      madinId: profil.id,
      tahun,
      sumberDana: formSumberDana.trim() || "DAU",
      jenis: formJenis,
      judul: formJudul.trim().toUpperCase(),
      labelKolomNama: formLabelKolomNama.trim() || "Nama Penerima",
      periode: formPeriode.trim().toUpperCase(),
      tanggalDokumen: formTglDokumen || getTodayIso(),
      tanggalLunas: formTglLunas || formTglDokumen || getTodayIso(),
      tempatTtd: formTempatTtd.trim() || toTitleCase(extractDesa(profil)),
      items: normalizedItems,
      totalDiterimakan: total,
      createdAt: existingDoc?.createdAt || nowIso,
      updatedAt: nowIso
    };

    saveDaftarPenerima(doc);
    loadData();
    setEditorOpen(false);
    showToast(editingId ? "Perubahan daftar penerima disimpan." : "Daftar penerima baru berhasil dibuat.");
  };

  // Delete document
  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    deleteDaftarPenerima(deleteTarget.id);
    if (previewDoc?.id === deleteTarget.id) {
      setPreviewDoc(null);
    }
    setDeleteTarget(null);
    loadData();
    showToast("Daftar penerima berhasil dihapus.");
  };

  // Master Nama handlers
  const handleSaveMaster = () => {
    setMasterError("");
    const trimmedNama = masterNama.trim();
    if (!trimmedNama) {
      setMasterError("Nama penerima wajib diisi.");
      return;
    }
    const item: MasterPenerima = {
      id: masterEditingId || generateId(),
      madinId: profil.id,
      nama: trimmedNama,
      jabatan: masterJabatan.trim() || undefined
    };
    saveMasterPenerima(item);
    setMasterNama("");
    setMasterJabatan("");
    setMasterEditingId(null);
    loadData();
    showToast(masterEditingId ? "Data master diperbarui." : "Nama ditambahkan ke Master.");
  };

  const handleEditMaster = (m: MasterPenerima) => {
    setMasterEditingId(m.id);
    setMasterNama(m.nama);
    setMasterJabatan(m.jabatan || "");
    setMasterError("");
  };

  const handleConfirmDeleteMaster = () => {
    if (!masterDeleteTarget) return;
    deleteMasterPenerima(masterDeleteTarget.id);
    if (masterEditingId === masterDeleteTarget.id) {
      setMasterEditingId(null);
      setMasterNama("");
      setMasterJabatan("");
    }
    setMasterDeleteTarget(null);
    loadData();
    showToast("Nama dihapus dari Master.");
  };

  // Derived institution display values for document
  const namaMadinBersih = cleanMadinName(profil.namaLembaga);
  const namaMadinUpper = (namaMadinBersih || profil.namaLembaga || "").toUpperCase();
  const namaMadinTitle = toTitleCase(namaMadinBersih || profil.namaLembaga || "");
  const alamatUpper = (extractDesa(profil) || "-").toUpperCase();
  const kecamatanUpper = (profil.kecamatan || "-").toUpperCase();
  const kabupatenUpper = (profil.kabupaten || "-").toUpperCase();

  // Print generator matching reference document exactly
  const handlePrint = (doc: DaftarPenerimaDoc, orientation: "portrait" | "landscape") => {
    const isLandscape = orientation === "landscape";
    const hasAnyPph = doc.items.some(it => (it.pphPersen || 0) > 0);
    const tglDokIndo = formatTanggalIndo(doc.tanggalDokumen);
    const tglLunasIndo = formatTanggalIndo(doc.tanggalLunas);
    const tempatTtdDisplay = doc.tempatTtd || toTitleCase(extractDesa(profil));

    const bodyRowsHtml = doc.items
      .map((it, idx) => {
        const nomor = idx + 1;
        const isOdd = nomor % 2 === 1;
        const pphVal = it.pphPersen || 0;
        const bruto = (Number(it.jumlah) || 0) * (Number(it.volume) || 0);
        const pphNominal = Math.max(0, bruto - it.diterimakan);

        const pphCellContent = hasAnyPph && pphVal > 0
          ? `<div style="font-size:8pt;color:#475569;text-align:right;margin-bottom:1px;">PPh ${escapeHtml(String(pphVal))}%: -${formatAngka(pphNominal)}</div>
             <div class="rp-cell"><span>Rp</span><span>${formatAngka(it.diterimakan)}</span></div>`
          : `<div class="rp-cell"><span>Rp</span><span>${formatAngka(it.diterimakan)}</span></div>`;

        return `
          <tr>
            <td class="c-no">${nomor}</td>
            <td class="c-nama">${escapeHtml(it.nama)}</td>
            <td class="c-jumlah"><div class="rp-cell"><span>Rp</span><span>${formatAngka(it.jumlah)}</span></div></td>
            <td class="c-vol">${escapeHtml(String(it.volume))}</td>
            <td class="c-terima">${pphCellContent}</td>
            <td class="c-ttd">${isOdd ? `${nomor}.` : ""}</td>
            <td class="c-ttd">${!isOdd ? `${nomor}.` : ""}</td>
          </tr>
        `;
      })
      .join("");

    const html = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(doc.judul)} - ${escapeHtml(namaMadinUpper)}</title>
  <style>
    @page {
      size: A4 ${orientation};
      margin: 0;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 0;
      font-family: Arial, Helvetica, sans-serif;
      color: #000;
      background: #e2e8f0;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .no-print {
      position: sticky;
      top: 0;
      background: #0f172a;
      color: #fff;
      padding: 10px 18px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 13px;
      z-index: 100;
    }
    .no-print button {
      border: none;
      border-radius: 6px;
      padding: 7px 14px;
      font-weight: 700;
      font-size: 12px;
      cursor: pointer;
      margin-left: 8px;
    }
    .btn-print { background: #059669; color: #fff; }
    .btn-close { background: #475569; color: #fff; }
    .sheet {
      width: ${isLandscape ? "297mm" : "210mm"};
      min-height: ${isLandscape ? "210mm" : "297mm"};
      margin: 16px auto;
      padding: ${isLandscape ? "12mm 14mm" : "14mm 12mm"};
      background: #fff;
      box-shadow: 0 10px 30px rgba(0,0,0,0.18);
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }
    .doc-header {
      text-align: center;
      margin-bottom: 14px;
      line-height: 1.4;
      font-weight: 700;
      font-size: ${isLandscape ? "12pt" : "11pt"};
      text-transform: uppercase;
    }
    .meta-table {
      width: auto;
      border-collapse: collapse;
      margin-bottom: 12px;
      font-size: ${isLandscape ? "10pt" : "9.5pt"};
    }
    .meta-table td {
      padding: 1.5px 0;
      vertical-align: top;
      border: none;
    }
    .meta-label {
      width: 145px;
      font-weight: 400;
    }
    .meta-colon {
      width: 14px;
      text-align: center;
    }
    .data-table {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
      font-size: ${isLandscape ? "9.5pt" : "9pt"};
    }
    .data-table th, .data-table td {
      border: 1px solid #000;
      padding: 5px 6px;
      vertical-align: middle;
    }
    .data-table thead th {
      background: #f1f3f5;
      font-weight: 700;
      text-align: center;
      padding: 7px 5px;
      line-height: 1.25;
    }
    .data-table tbody td {
      height: 36px;
    }
    .c-no { width: 6%; text-align: center; }
    .c-nama { width: ${isLandscape ? "28%" : "25%"}; text-align: left; word-wrap: break-word; }
    .c-jumlah { width: 15%; }
    .c-vol { width: 9%; text-align: center; }
    .c-terima { width: 17%; }
    .c-ttd {
      width: ${isLandscape ? "12.5%" : "14%"};
      vertical-align: middle;
      text-align: left;
      font-size: 9pt;
    }
    .rp-cell {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 4px;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .data-table tfoot td {
      background: #f1f3f5;
      font-weight: 700;
      padding: 5px 6px;
    }
    .sig-section {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      margin-top: 22px;
      font-size: ${isLandscape ? "9.5pt" : "9pt"};
      line-height: 1.45;
    }
    .sig-left {
      width: 45%;
      text-align: center;
      padding-top: 32px;
    }
    .sig-right {
      width: 45%;
      text-align: center;
    }
    .sig-space {
      height: 54px;
    }
    .sig-name {
      font-weight: 700;
      text-transform: uppercase;
    }
    .doc-footer {
      margin-top: 28px;
      font-size: 7.5pt;
      color: #64748b;
      font-style: italic;
      text-align: left;
    }
    @media print {
      body { background: #fff; }
      .no-print { display: none !important; }
      .sheet {
        margin: 0;
        box-shadow: none;
        width: ${isLandscape ? "297mm" : "210mm"};
        min-height: ${isLandscape ? "210mm" : "297mm"};
      }
    }
  </style>
</head>
<body>
  <div class="no-print">
    <div><strong>Pratinjau Cetak</strong> — ${escapeHtml(doc.judul)} (A4 ${isLandscape ? "Landscape" : "Portrait"})</div>
    <div>
      <button class="btn-print" onclick="window.print()">Cetak Dokumen</button>
      <button class="btn-close" onclick="window.close()">Tutup</button>
    </div>
  </div>
  <div class="sheet">
    <div>
      <div class="doc-header">
        <div>${escapeHtml(doc.judul)}</div>
        <div>MADRASAH DINIYAH ${escapeHtml(namaMadinUpper)}</div>
        <div>${escapeHtml(doc.periode)}</div>
      </div>

      <table class="meta-table">
        <tr>
          <td class="meta-label">NAMA MADIN</td>
          <td class="meta-colon">:</td>
          <td>${escapeHtml(namaMadinUpper)}</td>
        </tr>
        <tr>
          <td class="meta-label">ALAMAT</td>
          <td class="meta-colon">:</td>
          <td>${escapeHtml(alamatUpper)}</td>
        </tr>
        <tr>
          <td class="meta-label">KECAMATAN</td>
          <td class="meta-colon">:</td>
          <td>${escapeHtml(kecamatanUpper)}</td>
        </tr>
        <tr>
          <td class="meta-label">KABUPATEN</td>
          <td class="meta-colon">:</td>
          <td>${escapeHtml(kabupatenUpper)}</td>
        </tr>
      </table>

      <table class="data-table">
        <thead>
          <tr>
            <th class="c-no">NO</th>
            <th class="c-nama">${escapeHtml(doc.labelKolomNama)}</th>
            <th class="c-jumlah">Jumlah</th>
            <th class="c-vol">Volume</th>
            <th class="c-terima">PPh 21<br/>Diterimakan</th>
            <th colspan="2" style="width:${isLandscape ? "25%" : "28%"};">Tanda Tangan</th>
          </tr>
        </thead>
        <tbody>
          ${bodyRowsHtml}
        </tbody>
        <tfoot>
          <tr>
            <td colspan="4" style="text-align:center;">Jumlah</td>
            <td><div class="rp-cell"><span>Rp</span><span>${formatAngka(doc.totalDiterimakan)}</span></div></td>
            <td colspan="2"></td>
          </tr>
        </tfoot>
      </table>

      <div class="sig-section">
        <div class="sig-left">
          <div>Mengetahui,</div>
          <div>Kepala MD ${escapeHtml(namaMadinTitle)}</div>
          <div class="sig-space"></div>
          <div class="sig-name">${escapeHtml((profil.namaKepala || "-").toUpperCase())}</div>
        </div>
        <div class="sig-right">
          <div>${escapeHtml(tempatTtdDisplay)}, ${escapeHtml(tglDokIndo)}</div>
          <div>Lunas Dibayar, ${escapeHtml(tglLunasIndo)}</div>
          <div>Bendahara</div>
          <div class="sig-space"></div>
          <div class="sig-name">${escapeHtml((profil.namaBendahara || "-").toUpperCase())}</div>
        </div>
      </div>
    </div>

    <div class="doc-footer">printed by Santri</div>
  </div>
</body>
</html>`;

    const popup = window.open("", "_blank", "width=1000,height=780");
    if (popup && !popup.closed) {
      popup.document.open();
      popup.document.write(html);
      popup.document.close();
      setTimeout(() => {
        try {
          popup.focus();
          popup.print();
        } catch {
          // User can trigger print manually via toolbar button
        }
      }, 350);
    } else {
      // Hidden iframe fallback if popup blocked
      const iframe = document.createElement("iframe");
      iframe.style.position = "fixed";
      iframe.style.right = "0";
      iframe.style.bottom = "0";
      iframe.style.width = "0";
      iframe.style.height = "0";
      iframe.style.border = "0";
      document.body.appendChild(iframe);
      const iframeDoc = iframe.contentWindow?.document;
      if (iframeDoc) {
        iframeDoc.open();
        iframeDoc.write(html);
        iframeDoc.close();
        setTimeout(() => {
          try {
            iframe.contentWindow?.focus();
            iframe.contentWindow?.print();
          } finally {
            setTimeout(() => {
              iframe.remove();
            }, 1500);
          }
        }, 350);
      } else {
        iframe.remove();
        showToast("Tidak dapat membuka jendela cetak. Izinkan pop-up pada browser.", "error");
      }
    }
  };

  return (
    <div className="space-y-5">
      {/* Toast */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-[120] flex items-center gap-2 px-4 py-3 rounded-xl shadow-lg border text-xs font-bold ${
            toast.type === "success"
              ? "bg-emerald-900 text-white border-emerald-500/40"
              : "bg-red-900 text-white border-red-500/40"
          }`}
        >
          {toast.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-red-300 shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}

      {/* Header Banner */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 md:p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200/70">
              <Users className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-lg font-black text-slate-900 tracking-tight">
                Daftar Penerima (Honor / Insentif / Transport)
              </h2>
              <p className="text-xs text-slate-500">
                TA {tahun} {filterSumberDana ? `• Sumber Dana ${filterSumberDana}` : ""} — Kelola nama penerima berulang & cetak tanda terima bertanda tangan zig-zag otomatis.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setMasterModalOpen(true)}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold transition cursor-pointer border border-slate-200"
          >
            <UserPlus className="w-4 h-4 text-emerald-700" />
            <span>Kelola Master Nama ({masterList.length})</span>
          </button>
          <button
            type="button"
            onClick={handleOpenNew}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition shadow-md shadow-emerald-700/20 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Buat Daftar Penerima Baru</span>
          </button>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {["SEMUA", "Honorarium", "Insentif", "Bantuan Transport", "Lainnya"].map(j => {
            const active = jenisFilter === j;
            return (
              <button
                key={j}
                type="button"
                onClick={() => setJenisFilter(j)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition whitespace-nowrap cursor-pointer border ${
                  active
                    ? "bg-emerald-700 text-white border-emerald-700"
                    : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                }`}
              >
                {j === "SEMUA" ? "Semua Jenis" : j}
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Cari judul, periode, nama..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>
      </div>

      {/* List / Grid of Saved Documents */}
      {filteredDocs.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center space-y-3">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-slate-100 flex items-center justify-center text-slate-400">
            <FileText className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-slate-800">
              {docs.length === 0
                ? "Belum ada Daftar Penerima untuk tahun ini"
                : "Tidak ada dokumen yang cocok dengan pencarian"}
            </h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Simpan daftar nama ustadz di <strong>Master Nama</strong> sekali saja, lalu buat atau salin Daftar Penerima kapan pun dibutuhkan untuk SPJ.
            </p>
          </div>
          {docs.length === 0 && (
            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => setMasterModalOpen(true)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Isi Master Nama Dulu
              </button>
              <button
                type="button"
                onClick={handleOpenNew}
                className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer"
              >
                + Buat Daftar Penerima
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredDocs.map(doc => {
            const presetStyle = JENIS_PRESETS[doc.jenis]?.badgeClass || JENIS_PRESETS.Lainnya.badgeClass;
            return (
              <div
                key={doc.id}
                className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm hover:shadow-md transition flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${presetStyle}`}>
                        {doc.jenis}
                      </span>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                        {doc.sumberDana}
                      </span>
                    </div>
                    <span className="text-[11px] font-semibold text-slate-400 flex items-center gap-1 shrink-0">
                      <Calendar className="w-3 h-3" />
                      {formatTanggalIndo(doc.tanggalDokumen)}
                    </span>
                  </div>

                  <div>
                    <h3 className="text-sm font-black text-slate-900 leading-snug">
                      {doc.judul}
                    </h3>
                    <p className="text-xs font-semibold text-slate-500 mt-0.5">
                      {doc.periode}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-3 bg-slate-50 rounded-xl p-3 border border-slate-100">
                    <div>
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">
                        Jumlah Penerima
                      </span>
                      <span className="text-sm font-black text-slate-800">
                        {doc.items.length} Orang
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">
                        Total Diterimakan
                      </span>
                      <span className="text-sm font-black text-emerald-700">
                        Rp {formatAngka(doc.totalDiterimakan)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewOrientation("portrait");
                      setPreviewDoc(doc);
                    }}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Cetak / Pratinjau</span>
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleOpenEdit(doc)}
                      className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-emerald-700 border border-slate-200 transition cursor-pointer"
                      title="Edit"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDuplicate(doc)}
                      className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-blue-700 border border-slate-200 transition cursor-pointer"
                      title="Salin / Duplikat"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(doc)}
                      className="p-2 rounded-lg text-slate-600 hover:bg-red-50 hover:text-red-600 border border-slate-200 transition cursor-pointer"
                      title="Hapus"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ==================== EDITOR MODAL ==================== */}
      {editorOpen && (
        <div className="fixed inset-0 z-[90] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
            {/* Header */}
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-base font-black">
                  {editingId ? "Edit Daftar Penerima" : "Buat Daftar Penerima Baru"}
                </h3>
                <p className="text-[11px] text-slate-300">
                  {profil.namaLembaga} • Tahun Anggaran {tahun}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="p-2 rounded-xl hover:bg-white/10 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body */}
            <div className="p-5 md:p-6 overflow-y-auto space-y-5 flex-1">
              {formError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              {/* Preset Jenis */}
              <div className="space-y-2">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Jenis Dokumen (Template Cepat)
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(Object.keys(JENIS_PRESETS) as JenisDaftarPenerima[]).map(jenis => {
                    const active = formJenis === jenis;
                    return (
                      <button
                        key={jenis}
                        type="button"
                        onClick={() => handleSelectJenis(jenis)}
                        className={`px-3 py-2.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                          active
                            ? "bg-emerald-700 text-white border-emerald-700 shadow-sm"
                            : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                        }`}
                      >
                        {jenis}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Metadata Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="md:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Judul Dokumen
                  </label>
                  <input
                    type="text"
                    value={formJudul}
                    onChange={e => setFormJudul(e.target.value)}
                    placeholder="Contoh: DAFTAR PENERIMA HONOR USTADZ"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold uppercase focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Label Kolom Nama
                  </label>
                  <input
                    type="text"
                    value={formLabelKolomNama}
                    onChange={e => setFormLabelKolomNama(e.target.value)}
                    placeholder="Nama Ustadz"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Periode
                  </label>
                  <input
                    type="text"
                    list="dp-periode-presets"
                    value={formPeriode}
                    onChange={e => setFormPeriode(e.target.value)}
                    placeholder="BULAN JANUARI S/D DESEMBER"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs uppercase focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  <datalist id="dp-periode-presets">
                    {PERIODE_PRESETS.map(p => (
                      <option key={p} value={p} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Sumber Dana
                  </label>
                  <select
                    value={formSumberDana}
                    onChange={e => setFormSumberDana(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    {sumberDanaOptions.map(opt => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Tempat Tanda Tangan
                  </label>
                  <input
                    type="text"
                    value={formTempatTtd}
                    onChange={e => setFormTempatTtd(e.target.value)}
                    placeholder="Contoh: Poncol"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Tanggal Dokumen
                  </label>
                  <input
                    type="date"
                    value={formTglDokumen}
                    onChange={e => setFormTglDokumen(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Tanggal Lunas Dibayar
                  </label>
                  <input
                    type="date"
                    value={formTglLunas}
                    onChange={e => setFormTglLunas(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              {/* Bulk Tools */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
                <div className="flex flex-wrap items-end gap-3">
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                      Nominal Standar (Rp)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={defaultNominal}
                      onChange={e => setDefaultNominal(e.target.value)}
                      className="w-32 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                      Volume Standar
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={defaultVolume}
                      onChange={e => setDefaultVolume(e.target.value)}
                      className="w-20 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleApplyDefaultNominalVol}
                    className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-[11px] font-bold text-slate-700 cursor-pointer"
                  >
                    Terapkan ke Semua Baris
                  </button>

                  <div className="h-6 w-px bg-slate-300 hidden sm:block" />

                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                      PPh 21 Global (%)
                    </label>
                    <div className="flex items-center gap-1.5">
                      <div className="relative">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step="0.5"
                          value={globalPph}
                          onChange={e => setGlobalPph(e.target.value)}
                          className="w-20 pl-2.5 pr-6 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
                        />
                        <Percent className="w-3 h-3 text-slate-400 absolute right-2 top-1/2 -translate-y-1/2" />
                      </div>
                      <button
                        type="button"
                        onClick={handleApplyGlobalPph}
                        className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-[11px] font-bold text-slate-700 cursor-pointer"
                      >
                        Terapkan PPh
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => setPickerOpen(prev => !prev)}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>+ Ambil dari Master Nama ({masterList.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleAddRow}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-bold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>+ Tambah Baris Manual</span>
                  </button>
                </div>

                {/* Master Picker Drawer */}
                {pickerOpen && (
                  <div className="bg-white rounded-xl border border-emerald-200 p-3 space-y-3">
                    {masterList.length === 0 ? (
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-500">
                        <span>Belum ada nama tersimpan di Master Nama lembaga ini.</span>
                        <button
                          type="button"
                          onClick={() => setMasterModalOpen(true)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white font-bold cursor-pointer self-start"
                        >
                          Buka Master Nama
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-slate-700">
                            Pilih nama untuk ditambahkan:
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleAddFromMaster(masterList)}
                              className="px-2.5 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-bold cursor-pointer"
                            >
                              Tambah Semua ({masterList.length})
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const chosen = masterList.filter(m =>
                                  selectedMasterIds.includes(m.id)
                                );
                                handleAddFromMaster(chosen);
                              }}
                              disabled={selectedMasterIds.length === 0}
                              className="px-2.5 py-1 rounded-lg bg-blue-600 disabled:bg-slate-300 text-white text-[11px] font-bold cursor-pointer"
                            >
                              Tambahkan Terpilih ({selectedMasterIds.length})
                            </button>
                          </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 max-h-40 overflow-y-auto">
                          {masterList.map(m => {
                            const checked = selectedMasterIds.includes(m.id);
                            return (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() =>
                                  setSelectedMasterIds(prev =>
                                    prev.includes(m.id)
                                      ? prev.filter(x => x !== m.id)
                                      : [...prev, m.id]
                                  )
                                }
                                className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-left text-xs transition cursor-pointer ${
                                  checked
                                    ? "bg-emerald-50 border-emerald-400 text-emerald-900 font-bold"
                                    : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                                }`}
                              >
                                <span
                                  className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                                    checked
                                      ? "bg-emerald-600 border-emerald-600 text-white"
                                      : "bg-white border-slate-300"
                                  }`}
                                >
                                  {checked && <Check className="w-3 h-3" />}
                                </span>
                                <span className="truncate">
                                  {m.nama}
                                  {m.jabatan ? (
                                    <span className="text-[10px] text-slate-400 font-normal">
                                      {" "}({m.jabatan})
                                    </span>
                                  ) : null}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>

              {/* Rows Table */}
              <div className="overflow-x-auto border border-slate-200 rounded-2xl">
                <table className="w-full text-xs border-collapse min-w-[680px]">
                  <thead className="bg-slate-100 text-slate-700">
                    <tr>
                      <th className="py-2.5 px-2 text-center w-10 border-b border-slate-200">No</th>
                      <th className="py-2.5 px-3 text-left border-b border-slate-200">
                        {formLabelKolomNama || "Nama Penerima"}
                      </th>
                      <th className="py-2.5 px-2 text-right w-32 border-b border-slate-200">
                        Jumlah (Rp)
                      </th>
                      <th className="py-2.5 px-2 text-center w-20 border-b border-slate-200">
                        Volume
                      </th>
                      <th className="py-2.5 px-2 text-center w-20 border-b border-slate-200">
                        PPh (%)
                      </th>
                      <th className="py-2.5 px-3 text-right w-36 border-b border-slate-200">
                        Diterimakan (Rp)
                      </th>
                      <th className="py-2.5 px-2 text-center w-12 border-b border-slate-200">
                        Aksi
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {formItems.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-6 text-center text-slate-400">
                          Belum ada penerima. Klik "+ Ambil dari Master Nama" atau "+ Tambah Baris Manual".
                        </td>
                      </tr>
                    ) : (
                      formItems.map((it, idx) => (
                        <tr key={it.id} className="hover:bg-slate-50/70">
                          <td className="py-2 px-2 text-center font-bold text-slate-500">
                            {idx + 1}
                          </td>
                          <td className="py-2 px-2">
                            <input
                              type="text"
                              value={it.nama}
                              onChange={e => handleUpdateRow(it.id, "nama", e.target.value)}
                              placeholder="Nama lengkap penerima"
                              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                            />
                          </td>
                          <td className="py-2 px-2">
                            <input
                              type="number"
                              min={0}
                              value={it.jumlah}
                              onChange={e => handleUpdateRow(it.id, "jumlah", e.target.value)}
                              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-right tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500"
                            />
                          </td>
                          <td className="py-2 px-2">
                            <input
                              type="number"
                              min={0}
                              value={it.volume}
                              onChange={e => handleUpdateRow(it.id, "volume", e.target.value)}
                              className="w-full px-2 py-1.5 rounded-lg border border-slate-200 text-xs text-center tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500"
                            />
                          </td>
                          <td className="py-2 px-2">
                            <input
                              type="number"
                              min={0}
                              max={100}
                              step="0.5"
                              value={it.pphPersen ?? 0}
                              onChange={e => handleUpdateRow(it.id, "pphPersen", e.target.value)}
                              className="w-full px-2 py-1.5 rounded-lg border border-slate-200 text-xs text-center tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500"
                            />
                          </td>
                          <td className="py-2 px-3 text-right font-black text-emerald-700 tabular-nums whitespace-nowrap">
                            Rp {formatAngka(it.diterimakan)}
                          </td>
                          <td className="py-2 px-2 text-center">
                            <button
                              type="button"
                              onClick={() => handleRemoveRow(it.id)}
                              className="p-1.5 rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 transition cursor-pointer"
                              title="Hapus baris"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  <tfoot className="bg-slate-100 font-black text-slate-900">
                    <tr>
                      <td colSpan={5} className="py-2.5 px-3 text-right border-t border-slate-200">
                        Total Jumlah Diterimakan ({formItems.filter(i => i.nama.trim()).length} Penerima)
                      </td>
                      <td className="py-2.5 px-3 text-right text-emerald-800 border-t border-slate-200 tabular-nums whitespace-nowrap">
                        Rp {formatAngka(formTotal)}
                      </td>
                      <td className="border-t border-slate-200" />
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            {/* Footer */}
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="px-4 py-2.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSaveDoc}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow-md shadow-emerald-700/20 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>{editingId ? "Simpan Perubahan" : "Simpan Daftar Penerima"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MASTER NAMA MODAL ==================== */}
      {masterModalOpen && (
        <div className="fixed inset-0 z-[100] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-lg max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-sm font-black">Master Nama Penerima</h3>
                <p className="text-[11px] text-slate-300">
                  {profil.namaLembaga} — Tersimpan untuk dipakai berulang kali
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMasterModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white/10 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto flex-1">
              {masterError && (
                <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold">
                  {masterError}
                </div>
              )}

              <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200 space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                      Nama Lengkap
                    </label>
                    <input
                      type="text"
                      value={masterNama}
                      onChange={e => setMasterNama(e.target.value)}
                      placeholder="Contoh: Mahmudi"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                      Jabatan (Opsional)
                    </label>
                    <input
                      type="text"
                      value={masterJabatan}
                      onChange={e => setMasterJabatan(e.target.value)}
                      placeholder="Contoh: Ustadz / Kepala MD"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2">
                  {masterEditingId && (
                    <button
                      type="button"
                      onClick={() => {
                        setMasterEditingId(null);
                        setMasterNama("");
                        setMasterJabatan("");
                      }}
                      className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-bold text-slate-600 cursor-pointer"
                    >
                      Batal Edit
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleSaveMaster}
                    className="px-4 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer"
                  >
                    {masterEditingId ? "Update Nama" : "+ Tambah ke Master"}
                  </button>
                </div>
              </div>

              <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden">
                {masterList.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-400">
                    Belum ada nama penerima tersimpan.
                  </div>
                ) : (
                  masterList.map((m, idx) => (
                    <div
                      key={m.id}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-2 bg-white hover:bg-slate-50"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="text-[11px] font-bold text-slate-400 w-5 text-center shrink-0">
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-800 truncate">{m.nama}</p>
                          {m.jabatan && (
                            <p className="text-[10px] text-slate-500 truncate">{m.jabatan}</p>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleEditMaster(m)}
                          className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-emerald-700 cursor-pointer"
                          title="Edit"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setMasterDeleteTarget(m)}
                          className="p-1.5 rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                          title="Hapus"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end shrink-0">
              <button
                type="button"
                onClick={() => setMasterModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold cursor-pointer"
              >
                Selesai
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== PRINT PREVIEW MODAL ==================== */}
      {previewDoc && (
        <div className="fixed inset-0 z-[95] bg-slate-900/70 backdrop-blur-sm flex flex-col">
          {/* Toolbar */}
          <div className="px-4 py-3 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2 shrink-0 border-b border-slate-700">
            <div className="min-w-0">
              <h3 className="text-sm font-black truncate">{previewDoc.judul}</h3>
              <p className="text-[11px] text-slate-300 truncate">
                {previewDoc.periode} • Sumber Dana {previewDoc.sumberDana}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setPreviewOrientation(prev => (prev === "portrait" ? "landscape" : "portrait"))
                }
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-bold border border-slate-600 cursor-pointer"
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span>
                  {previewOrientation === "portrait" ? "A4 Portrait (Tegak)" : "A4 Landscape (Mendatar)"}
                </span>
              </button>
              <button
                type="button"
                onClick={() => handlePrint(previewDoc, previewOrientation)}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer shadow-md"
              >
                <Printer className="w-4 h-4" />
                <span>Cetak / Simpan PDF</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white cursor-pointer"
                aria-label="Tutup pratinjau"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Paper Canvas */}
          <div className="flex-1 overflow-auto p-4 sm:p-8 flex justify-center items-start bg-slate-800/60">
            <div
              className="bg-white text-black shadow-2xl flex flex-col justify-between shrink-0"
              style={{
                width: previewOrientation === "landscape" ? "297mm" : "210mm",
                minHeight: previewOrientation === "landscape" ? "210mm" : "297mm",
                padding: previewOrientation === "landscape" ? "12mm 14mm" : "14mm 12mm",
                fontFamily: "Arial, Helvetica, sans-serif",
                boxSizing: "border-box"
              }}
            >
              <div>
                {/* Centered Title */}
                <div
                  style={{
                    textAlign: "center",
                    fontWeight: 700,
                    fontSize: previewOrientation === "landscape" ? "12pt" : "11pt",
                    lineHeight: 1.4,
                    marginBottom: "14px",
                    textTransform: "uppercase"
                  }}
                >
                  <div>{previewDoc.judul}</div>
                  <div>MADRASAH DINIYAH {namaMadinUpper}</div>
                  <div>{previewDoc.periode}</div>
                </div>

                {/* Borderless Metadata */}
                <table
                  style={{
                    borderCollapse: "collapse",
                    marginBottom: "12px",
                    fontSize: previewOrientation === "landscape" ? "10pt" : "9.5pt"
                  }}
                >
                  <tbody>
                    <tr>
                      <td style={{ width: "145px", padding: "1.5px 0" }}>NAMA MADIN</td>
                      <td style={{ width: "14px", textAlign: "center", padding: "1.5px 0" }}>:</td>
                      <td style={{ padding: "1.5px 0" }}>{namaMadinUpper}</td>
                    </tr>
                    <tr>
                      <td style={{ padding: "1.5px 0" }}>ALAMAT</td>
                      <td style={{ textAlign: "center", padding: "1.5px 0" }}>:</td>
                      <td style={{ padding: "1.5px 0" }}>{alamatUpper}</td>
                    </tr>
                    <tr>
                      <td style={{ padding: "1.5px 0" }}>KECAMATAN</td>
                      <td style={{ textAlign: "center", padding: "1.5px 0" }}>:</td>
                      <td style={{ padding: "1.5px 0" }}>{kecamatanUpper}</td>
                    </tr>
                    <tr>
                      <td style={{ padding: "1.5px 0" }}>KABUPATEN</td>
                      <td style={{ textAlign: "center", padding: "1.5px 0" }}>:</td>
                      <td style={{ padding: "1.5px 0" }}>{kabupatenUpper}</td>
                    </tr>
                  </tbody>
                </table>

                {/* Bordered Recipient Table */}
                <table
                  style={{
                    width: "100%",
                    borderCollapse: "collapse",
                    tableLayout: "fixed",
                    fontSize: previewOrientation === "landscape" ? "9.5pt" : "9pt"
                  }}
                >
                  <thead>
                    <tr style={{ backgroundColor: "#f1f3f5" }}>
                      <th
                        style={{
                          border: "1px solid #000",
                          padding: "7px 4px",
                          width: "6%",
                          textAlign: "center",
                          fontWeight: 700
                        }}
                      >
                        NO
                      </th>
                      <th
                        style={{
                          border: "1px solid #000",
                          padding: "7px 6px",
                          width: previewOrientation === "landscape" ? "28%" : "25%",
                          textAlign: "center",
                          fontWeight: 700
                        }}
                      >
                        {previewDoc.labelKolomNama}
                      </th>
                      <th
                        style={{
                          border: "1px solid #000",
                          padding: "7px 5px",
                          width: "15%",
                          textAlign: "center",
                          fontWeight: 700
                        }}
                      >
                        Jumlah
                      </th>
                      <th
                        style={{
                          border: "1px solid #000",
                          padding: "7px 4px",
                          width: "9%",
                          textAlign: "center",
                          fontWeight: 700
                        }}
                      >
                        Volume
                      </th>
                      <th
                        style={{
                          border: "1px solid #000",
                          padding: "7px 5px",
                          width: "17%",
                          textAlign: "center",
                          fontWeight: 700,
                          lineHeight: 1.25
                        }}
                      >
                        PPh 21
                        <br />
                        Diterimakan
                      </th>
                      <th
                        colSpan={2}
                        style={{
                          border: "1px solid #000",
                          padding: "7px 5px",
                          width: previewOrientation === "landscape" ? "25%" : "28%",
                          textAlign: "center",
                          fontWeight: 700
                        }}
                      >
                        Tanda Tangan
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {previewDoc.items.map((it, idx) => {
                      const nomor = idx + 1;
                      const isOdd = nomor % 2 === 1;
                      const pphVal = it.pphPersen || 0;
                      const bruto = (Number(it.jumlah) || 0) * (Number(it.volume) || 0);
                      const pphNominal = Math.max(0, bruto - it.diterimakan);
                      return (
                        <tr key={it.id}>
                          <td
                            style={{
                              border: "1px solid #000",
                              padding: "5px 4px",
                              height: "36px",
                              textAlign: "center",
                              verticalAlign: "middle"
                            }}
                          >
                            {nomor}
                          </td>
                          <td
                            style={{
                              border: "1px solid #000",
                              padding: "5px 6px",
                              height: "36px",
                              textAlign: "left",
                              verticalAlign: "middle",
                              wordWrap: "break-word"
                            }}
                          >
                            {it.nama}
                          </td>
                          <td
                            style={{
                              border: "1px solid #000",
                              padding: "5px 6px",
                              height: "36px",
                              verticalAlign: "middle"
                            }}
                          >
                            <div
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                gap: "4px",
                                fontVariantNumeric: "tabular-nums",
                                whiteSpace: "nowrap"
                              }}
                            >
                              <span>Rp</span>
                              <span>{formatAngka(it.jumlah)}</span>
                            </div>
                          </td>
                          <td
                            style={{
                              border: "1px solid #000",
                              padding: "5px 4px",
                              height: "36px",
                              textAlign: "center",
                              verticalAlign: "middle"
                            }}
                          >
                            {it.volume}
                          </td>
                          <td
                            style={{
                              border: "1px solid #000",
                              padding: "5px 6px",
                              height: "36px",
                              verticalAlign: "middle"
                            }}
                          >
                            {pphVal > 0 && (
                              <div
                                style={{
                                  fontSize: "7.5pt",
                                  color: "#475569",
                                  textAlign: "right",
                                  marginBottom: "1px"
                                }}
                              >
                                PPh {pphVal}%: -{formatAngka(pphNominal)}
                              </div>
                            )}
                            <div
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                gap: "4px",
                                fontVariantNumeric: "tabular-nums",
                                whiteSpace: "nowrap"
                              }}
                            >
                              <span>Rp</span>
                              <span>{formatAngka(it.diterimakan)}</span>
                            </div>
                          </td>
                          <td
                            style={{
                              border: "1px solid #000",
                              padding: "5px 6px",
                              height: "36px",
                              width: previewOrientation === "landscape" ? "12.5%" : "14%",
                              textAlign: "left",
                              verticalAlign: "middle"
                            }}
                          >
                            {isOdd ? `${nomor}.` : ""}
                          </td>
                          <td
                            style={{
                              border: "1px solid #000",
                              padding: "5px 6px",
                              height: "36px",
                              width: previewOrientation === "landscape" ? "12.5%" : "14%",
                              textAlign: "left",
                              verticalAlign: "middle"
                            }}
                          >
                            {!isOdd ? `${nomor}.` : ""}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr style={{ backgroundColor: "#f1f3f5", fontWeight: 700 }}>
                      <td
                        colSpan={4}
                        style={{
                          border: "1px solid #000",
                          padding: "5px 6px",
                          textAlign: "center"
                        }}
                      >
                        Jumlah
                      </td>
                      <td
                        style={{
                          border: "1px solid #000",
                          padding: "5px 6px"
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            gap: "4px",
                            fontVariantNumeric: "tabular-nums",
                            whiteSpace: "nowrap"
                          }}
                        >
                          <span>Rp</span>
                          <span>{formatAngka(previewDoc.totalDiterimakan)}</span>
                        </div>
                      </td>
                      <td colSpan={2} style={{ border: "1px solid #000", padding: "5px 6px" }} />
                    </tr>
                  </tfoot>
                </table>

                {/* Signatures (without NIP. -) */}
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                    marginTop: "22px",
                    fontSize: previewOrientation === "landscape" ? "9.5pt" : "9pt",
                    lineHeight: 1.45
                  }}
                >
                  <div style={{ width: "45%", textAlign: "center", paddingTop: "32px" }}>
                    <div>Mengetahui,</div>
                    <div>Kepala MD {namaMadinTitle}</div>
                    <div style={{ height: "54px" }} />
                    <div style={{ fontWeight: 700, textTransform: "uppercase" }}>
                      {(profil.namaKepala || "-").toUpperCase()}
                    </div>
                  </div>
                  <div style={{ width: "45%", textAlign: "center" }}>
                    <div>
                      {previewDoc.tempatTtd || toTitleCase(extractDesa(profil))},{" "}
                      {formatTanggalIndo(previewDoc.tanggalDokumen)}
                    </div>
                    <div>
                      Lunas Dibayar, {formatTanggalIndo(previewDoc.tanggalLunas)}
                    </div>
                    <div>Bendahara</div>
                    <div style={{ height: "54px" }} />
                    <div style={{ fontWeight: 700, textTransform: "uppercase" }}>
                      {(profil.namaBendahara || "-").toUpperCase()}
                    </div>
                  </div>
                </div>
              </div>

              {/* Footer */}
              <div
                style={{
                  marginTop: "28px",
                  fontSize: "7.5pt",
                  color: "#64748b",
                  fontStyle: "italic",
                  textAlign: "left"
                }}
              >
                printed by Santri
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== DELETE DOC CONFIRM MODAL ==================== */}
      {deleteTarget && (
        <div className="fixed inset-0 z-[110] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-sm w-full p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-red-50 text-red-600 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h4 className="text-sm font-black text-slate-900">Hapus Daftar Penerima?</h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Dokumen <strong>{deleteTarget.judul}</strong> ({deleteTarget.periode}) akan dihapus permanen.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
              >
                Ya, Hapus
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== DELETE MASTER CONFIRM MODAL ==================== */}
      {masterDeleteTarget && (
        <div className="fixed inset-0 z-[115] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-sm w-full p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-red-50 text-red-600 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h4 className="text-sm font-black text-slate-900">Hapus dari Master Nama?</h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Nama <strong>{masterDeleteTarget.nama}</strong> akan dihapus dari daftar Master. Dokumen yang sudah dibuat sebelumnya tidak akan berubah.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setMasterDeleteTarget(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteMaster}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
              >
                Ya, Hapus
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
