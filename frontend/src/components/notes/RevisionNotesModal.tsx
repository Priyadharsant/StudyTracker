import React, { useState, useEffect } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Link from '@tiptap/extension-link';
import Image from '@tiptap/extension-image';
import {
  Bold,
  Italic,
  List,
  ListOrdered,
  Heading1,
  Heading2,
  Code,
  Save,
  Check,
  Trash2,
  X,
  Sparkles,
  ImageIcon
} from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { PromptModal } from '../common/PromptModal';
import { AiNoteGeneratorModal } from './AiNoteGeneratorModal';
import { MarkdownViewer } from '../common/MarkdownViewer';
import { NotesThemeToggle } from '../common/NotesThemeToggle';

interface RevisionNotesModalProps {
  topicId: string;
  topicTitle: string;
  isOpen: boolean;
  onClose: () => void;
  onSaved?: () => void;
}

export const RevisionNotesModal: React.FC<RevisionNotesModalProps> = ({
  topicId,
  topicTitle,
  isOpen,
  onClose,
  onSaved
}) => {
  const { toast } = useToast();
  const [noteId, setNoteId] = useState<string | null>(null);
  const [noteOrigin, setNoteOrigin] = useState<'ai' | 'manual'>('ai');
  const [markdownContent, setMarkdownContent] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [lastSaved, setLastSaved] = useState<string | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [aiGeneratorOpen, setAiGeneratorOpen] = useState(false);
  const [aiEditMode, setAiEditMode] = useState(false);
  const [confirmAiEditOpen, setConfirmAiEditOpen] = useState(false);
  const [imagePromptOpen, setImagePromptOpen] = useState(false);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ link: false }),
      Link.configure({
        openOnClick: true,
        autolink: true
      }),
      Image.configure({
        allowBase64: true,
        inline: true
      })
    ],
    content: ''
  });

  useEffect(() => {
    if (!isOpen || !topicId) return;

    const fetchNote = async () => {
      setLoading(true);
      try {
        const res = await api.get(`/topics/${topicId}/notes`);
        if (res.data.success && res.data.note) {
          setNoteId(res.data.note._id);
          const origin: 'ai' | 'manual' = res.data.note.origin === 'manual' ? 'manual' : 'ai';
          setNoteOrigin(origin);
          const content = res.data.note.content || '';
          if (origin === 'ai') {
            setMarkdownContent(content);
            editor?.commands.setContent('', { emitUpdate: false });
          } else {
            setMarkdownContent(null);
            if (editor && editor.getHTML() !== content) editor.commands.setContent(content, { emitUpdate: false });
          }
          if (res.data.note.updatedAt) {
            setLastSaved(new Date(res.data.note.updatedAt).toLocaleTimeString());
          }
        } else if (res.data.success) {
          setNoteId(null);
          setNoteOrigin('manual');
          setMarkdownContent(null);
          editor?.commands.setContent('', { emitUpdate: false });
          setLastSaved(null);
        }
      } catch (err: any) {
        toast('Failed to load notes', 'error');
      } finally {
        setLoading(false);
      }
    };

    fetchNote();

  }, [isOpen, topicId, editor]);

  const saveNote = async (contentToSave?: string, contentFormat: 'markdown' | 'html' = 'html', origin: 'ai' | 'manual' = noteOrigin) => {
    if (!topicId || (!editor && contentFormat === 'html')) return;
    const content = contentToSave !== undefined
      ? contentToSave
      : contentFormat === 'markdown' ? (markdownContent || '') : editor?.getHTML() || '';

    setSaving(true);
    try {
      const res = await api.post(`/topics/${topicId}/notes`, { content, contentFormat, origin });
      if (res.data.success) {
        setNoteId(res.data.note._id);
        setNoteOrigin(origin);
        setLastSaved(new Date().toLocaleTimeString());
        toast('Notes saved successfully', 'success');
        if (onSaved) onSaved();
        return true;
      }
      return false;
    } catch {
      toast('Failed to save note', 'error');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleInsertAiNote = async (markdownSource: string, mode: 'replace' | 'append') => {
    if (!editor) return;
    const content = mode === 'replace'
      ? markdownSource
      : `${markdownContent ?? editor.getHTML()}\n\n---\n\n${markdownSource}`;
    const saved = await saveNote(content, 'markdown', 'ai');
    if (saved) {
      setMarkdownContent(content);
      editor.commands.setContent('', { emitUpdate: false });
    }
  };

  const openAiNotes = () => {
    if (noteOrigin === 'ai') {
      setConfirmAiEditOpen(true);
      return;
    }
    setAiEditMode(false);
    setAiGeneratorOpen(true);
  };

  const confirmAiEdit = () => {
    setConfirmAiEditOpen(false);
    setAiEditMode(true);
    setAiGeneratorOpen(true);
  };

  const handleDelete = async () => {
    if (!noteId) return;
    try {
      await api.delete(`/notes/${noteId}`);
      if (editor) editor.commands.setContent('', { emitUpdate: false });
      setMarkdownContent(null);
      setLastSaved(null);
      toast('Note cleared', 'info');
      setDeleteConfirmOpen(false);
      if (onSaved) onSaved();
    } catch {
      toast('Failed to delete note', 'error');
    }
  };

  if (!isOpen) return null;

  return (
    <>
      <div className="revision-notes-backdrop fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 animate-in fade-in">
        <div className="revision-notes-modal w-full max-w-4xl h-[92vh] sm:h-[85vh] border rounded-2xl shadow-2xl flex flex-col overflow-hidden">
          {/* Header */}
          <div className="revision-notes-header flex flex-col sm:flex-row sm:items-center justify-between px-4 sm:px-6 py-3 sm:py-4 border-b gap-2.5">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="revision-notes-eyebrow text-[11px] uppercase tracking-wider font-bold">
                  Revision Notes
                </span>
                {lastSaved && (
                  <span className="text-[11px] text-slate-400 flex items-center gap-1">
                    <Check className="w-3 h-3 text-emerald-500" /> Saved {lastSaved}
                  </span>
                )}
                {saving && <span className="text-[11px] text-amber-500 animate-pulse">Saving...</span>}
              </div>
              <h3 className="font-semibold text-base sm:text-lg truncate">
                {topicTitle}
              </h3>
            </div>

            <div className="revision-notes-actions flex items-center gap-1.5 sm:gap-2 self-end sm:self-auto shrink-0">
              <button
                type="button"
                onClick={openAiNotes}
                disabled={loading}
                aria-label="AI Notes"
                className="revision-notes-ai-button flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 bg-gradient-to-r from-purple-600 to-blue-600 hover:from-purple-700 hover:to-blue-700 text-white rounded-lg text-xs sm:text-sm font-medium transition shadow-xs"
                title="Generate or polish notes with AI"
              >
                <Sparkles className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-300" />
                <span>AI Notes</span>
              </button>
              <button
                type="button"
                onClick={() => saveNote(markdownContent ?? editor?.getHTML() ?? '', markdownContent !== null ? 'markdown' : 'html', noteOrigin)}
                disabled={saving || loading}
                className="flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs sm:text-sm font-medium transition shadow-xs disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                <span>Save</span>
              </button>
              <NotesThemeToggle />
              {noteId && (
                <button
                  type="button"
                  onClick={() => setDeleteConfirmOpen(true)}
                  aria-label="Delete note"
                  className="revision-notes-icon-button revision-notes-delete-button min-h-11 min-w-11 p-1.5 sm:p-2 rounded-lg transition"
                  title="Delete note"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
              <button
                onClick={onClose}
                aria-label="Close revision notes"
                title="Close"
                className="revision-notes-icon-button min-h-11 min-w-11 p-1.5 sm:p-2 rounded-lg transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Formatting Toolbar */}
          {editor && markdownContent === null && (
            <div className="revision-notes-toolbar flex flex-wrap items-center gap-1 px-4 py-2 border-b">
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleBold().run()}
                className={`revision-notes-format-button p-1.5 rounded transition ${editor.isActive('bold') ? 'is-active' : ''}`}
                title="Bold"
              >
                <Bold className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleItalic().run()}
                className={`revision-notes-format-button p-1.5 rounded transition ${editor.isActive('italic') ? 'is-active' : ''}`}
                title="Italic"
              >
                <Italic className="w-4 h-4" />
              </button>
              <div className="revision-notes-toolbar-divider w-[1px] h-4 mx-1" />
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
                className={`revision-notes-format-button p-1.5 rounded transition ${editor.isActive('heading', { level: 1 }) ? 'is-active' : ''}`}
                title="Heading 1"
              >
                <Heading1 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
                className={`revision-notes-format-button p-1.5 rounded transition ${editor.isActive('heading', { level: 2 }) ? 'is-active' : ''}`}
                title="Heading 2"
              >
                <Heading2 className="w-4 h-4" />
              </button>
              <div className="revision-notes-toolbar-divider w-[1px] h-4 mx-1" />
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleBulletList().run()}
                className={`revision-notes-format-button p-1.5 rounded transition ${editor.isActive('bulletList') ? 'is-active' : ''}`}
                title="Bullet List"
              >
                <List className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleOrderedList().run()}
                className={`revision-notes-format-button p-1.5 rounded transition ${editor.isActive('orderedList') ? 'is-active' : ''}`}
                title="Numbered List"
              >
                <ListOrdered className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleCodeBlock().run()}
                className={`revision-notes-format-button p-1.5 rounded transition ${editor.isActive('codeBlock') ? 'is-active' : ''}`}
                title="Code Block"
              >
                <Code className="w-4 h-4" />
              </button>
              <div className="revision-notes-toolbar-divider w-[1px] h-4 mx-1" />
              <button
                type="button"
                onClick={() => {
                  setImagePromptOpen(true);
                }}
                className="revision-notes-format-button p-1.5 rounded transition"
                title="Insert Image by URL"
              >
                <ImageIcon className="w-4 h-4" />
              </button>
            </div>
          )}
          {/* Editor Body */}
          <div className="revision-notes-body flex-1 min-h-0 overflow-y-auto p-6 focus-within:ring-0">
            {loading ? (
              <div className="flex items-center justify-center h-48 revision-notes-muted">
                Loading notes...
              </div>
            ) : markdownContent !== null ? (
              <MarkdownViewer content={markdownContent} />
            ) : (
              <EditorContent
                editor={editor}
                className="prose max-w-none min-h-[300px] outline-hidden focus:outline-hidden"
              />
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog
        isOpen={confirmAiEditOpen}
        title="Edit AI-generated notes?"
        message="The current note will be sent to AI with your requested changes. It will stay unchanged until you apply the preview."
        confirmLabel="Continue with AI"
        onConfirm={confirmAiEdit}
        onCancel={() => setConfirmAiEditOpen(false)}
      />

      <ConfirmDialog
        isOpen={deleteConfirmOpen}
        title="Clear Revision Note?"
        message="Are you sure you want to delete all notes for this topic? This cannot be undone."
        confirmLabel="Clear Note"
        danger
        onConfirm={handleDelete}
        onCancel={() => setDeleteConfirmOpen(false)}
      />

      <AiNoteGeneratorModal
        isOpen={aiGeneratorOpen}
        onClose={() => {
          setAiGeneratorOpen(false);
          setAiEditMode(false);
        }}
        topicTitle={topicTitle}
        mode={aiEditMode ? 'edit' : 'generate'}
        initialMarkdown={aiEditMode ? markdownContent ?? editor?.getHTML() ?? '' : ''}
        onInsertNote={handleInsertAiNote}
      />
    </>
  );
};
