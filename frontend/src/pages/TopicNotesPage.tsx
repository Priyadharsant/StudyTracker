import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import LinkExtension from '@tiptap/extension-link';
import ImageExtension from '@tiptap/extension-image';
import {
  ArrowLeft,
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
  Sparkles,
  BookOpen,
  ImageIcon,
  Edit3
} from 'lucide-react';
import api from '../services/api';
import { useToast } from '../contexts/ToastContext';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { PromptModal } from '../components/common/PromptModal';
import { AiNoteGeneratorModal } from '../components/notes/AiNoteGeneratorModal';
import { MarkdownViewer } from '../components/common/MarkdownViewer';

export const TopicNotesPage: React.FC = () => {
  const { topicId } = useParams<{ topicId: string }>();
  const navigate = useNavigate();
  const { toast } = useToast();

  const [topic, setTopic] = useState<any>(null);
  const [noteId, setNoteId] = useState<string | null>(null);
  const [markdownContent, setMarkdownContent] = useState<string | null>(null);
  const [noteOrigin, setNoteOrigin] = useState<'ai' | 'manual'>('ai');
  const [editingManual, setEditingManual] = useState(false);
  const [confirmAiEditOpen, setConfirmAiEditOpen] = useState(false);
  const [aiEditMode, setAiEditMode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [lastSaved, setLastSaved] = useState<string | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [imagePromptOpen, setImagePromptOpen] = useState(false);
  const [aiGeneratorOpen, setAiGeneratorOpen] = useState(false);
  const [createChoiceOpen, setCreateChoiceOpen] = useState(false);
  const [hasNoteContent, setHasNoteContent] = useState(false);
  const saveSequenceRef = useRef(0);
  const saveQueueRef = useRef<Promise<unknown>>(Promise.resolve());
  const createChoiceMadeRef = useRef(false);
  const loadedTopicIdRef = useRef<string | null>(null);
  const pendingEditorContentRef = useRef<string | null>(null);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ link: false }),
      LinkExtension.configure({
        openOnClick: true,
        autolink: true
      }),
      ImageExtension.configure({
        allowBase64: true,
        inline: true
      })
    ],
    content: ''
  });

  useEffect(() => {
    if (!topicId) return;
    if (loadedTopicIdRef.current !== topicId) {
      loadedTopicIdRef.current = topicId;
      createChoiceMadeRef.current = false;
      setLoading(true);
      setNoteId(null);
      setTopic(null);
      setMarkdownContent(null);
      setNoteOrigin('manual');
      setEditingManual(false);
      setHasNoteContent(false);
      setLastSaved(null);
      pendingEditorContentRef.current = null;
      if (editor?.isInitialized) editor.commands.setContent('', { emitUpdate: false });
    }

    const fetchTopicAndNote = async () => {
      try {
        // Fetch note
        const res = await api.get(`/topics/${topicId}/notes`);
        if (res.data.success && res.data.note && !createChoiceMadeRef.current) {
          setNoteId(res.data.note._id);
          // Existing notes without an origin are treated as AI-generated, as agreed.
          const origin: 'ai' | 'manual' = res.data.note.origin === 'manual' ? 'manual' : 'ai';
          setNoteOrigin(origin);
          const content = res.data.note.content || '';
          setHasNoteContent(Boolean(content.trim()));
          if (origin === 'ai') {
            setMarkdownContent(content);
            setEditingManual(false);
            editor?.setEditable(false);
            if (editor?.isInitialized) editor.commands.setContent('', { emitUpdate: false });
          } else {
            setMarkdownContent(null);
            setEditingManual(false);
            if (editor?.isInitialized) {
              editor.setEditable(false);
              if (editor.getHTML() !== content) editor.commands.setContent(content, { emitUpdate: false });
            } else {
              pendingEditorContentRef.current = content;
            }
          }
          if (res.data.note.updatedAt) {
            setLastSaved(new Date(res.data.note.updatedAt).toLocaleTimeString());
          }
          if (res.data.note.topicId) {
            setTopic(res.data.note.topicId);
          }
        } else if (res.data.success && !createChoiceMadeRef.current) {
          setNoteId(null);
          setMarkdownContent(null);
          setNoteOrigin('manual');
          setEditingManual(false);
          setHasNoteContent(false);
          setLastSaved(null);
          if (editor?.isInitialized) editor.commands.setContent('', { emitUpdate: false });
        }
      } catch (err: any) {
        console.error('Failed to load topic note:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchTopicAndNote();

  }, [topicId, editor]);

  useEffect(() => {
    if (!editor?.isInitialized) return;
    if (pendingEditorContentRef.current !== null) {
      editor.commands.setContent(pendingEditorContentRef.current, { emitUpdate: false });
      pendingEditorContentRef.current = null;
    }
    editor.setEditable(editingManual);
  }, [editor, editingManual]);

  const saveNote = async (
    contentToSave?: string,
    contentFormat: 'markdown' | 'html' = 'html',
    origin: 'ai' | 'manual' = noteOrigin
  ) => {
    if (!topicId || (!editor && contentFormat === 'html')) return;
    const content = contentToSave !== undefined
      ? contentToSave
      : contentFormat === 'markdown' ? (markdownContent || '') : editor?.getHTML() || '';

    const saveSequence = ++saveSequenceRef.current;
    setSaving(true);
    const saveOperation = saveQueueRef.current.then(async () => {
      if (saveSequence !== saveSequenceRef.current) return false;
      try {
        const res = await api.post(`/topics/${topicId}/notes`, { content, contentFormat, origin });
        if (!res.data.success || saveSequence !== saveSequenceRef.current) return false;
        setNoteId(res.data.note._id);
        setNoteOrigin(res.data.note.origin === 'manual' ? 'manual' : 'ai');
        setHasNoteContent(Boolean(res.data.note.content?.trim()));
        setLastSaved(new Date().toLocaleTimeString());
        if (contentFormat === 'html' && origin === 'manual') {
          setEditingManual(false);
          editor?.setEditable(false);
        }
        toast('Notes saved successfully', 'success');
        return true;
      } catch {
        if (saveSequence === saveSequenceRef.current) toast('Failed to save note', 'error');
        return false;
      } finally {
        if (saveSequence === saveSequenceRef.current) setSaving(false);
      }
    });
    saveQueueRef.current = saveOperation.catch(() => false);
    return saveOperation;
  };

  const handleEditClick = () => {
    if (noteOrigin === 'ai') {
      setConfirmAiEditOpen(true);
      return;
    }
    // Manual notes are stored as TipTap HTML. Ensure the latest loaded content
    // is present before switching the editor on.
    if (editor && markdownContent !== null) {
      editor.commands.setContent(markdownContent, { emitUpdate: false });
      setMarkdownContent(null);
    }
    if (editor) editor.setEditable(true);
    setEditingManual(true);
  };

  const handleCreateChoice = (origin: 'ai' | 'manual') => {
    createChoiceMadeRef.current = true;
    setCreateChoiceOpen(false);
    setNoteOrigin(origin);
    if (origin === 'ai') {
      setAiEditMode(false);
      setAiGeneratorOpen(true);
      return;
    }
    setMarkdownContent(null);
    if (editor) {
      editor.commands.setContent('', { emitUpdate: false });
      editor.setEditable(true);
    }
    setEditingManual(true);
  };

  const handleConfirmAiEdit = () => {
    setConfirmAiEditOpen(false);
    setAiEditMode(true);
    setAiGeneratorOpen(true);
  };

  const handleInsertAiNote = (markdownSource: string, mode: 'replace' | 'append') => {
    const content = mode === 'replace'
      ? markdownSource
      : `${markdownContent ?? editor?.getHTML() ?? ''}\n\n---\n\n${markdownSource}`;
    // Commit the format/origin transition only after Mongo confirms the AI
    // content and origin were saved together.
    void saveNote(content, 'markdown', 'ai').then((saved) => {
      if (!saved) return;
      setMarkdownContent(content);
      setEditingManual(false);
      editor?.setEditable(false);
      editor?.commands.setContent('', { emitUpdate: false });
    });
  };

  const handleDelete = async () => {
    if (!noteId) return;
    try {
      await api.delete(`/notes/${noteId}`);
      if (editor) editor.commands.setContent('', { emitUpdate: false });
      setNoteId(null);
      setMarkdownContent(null);
      setNoteOrigin('manual');
      setEditingManual(false);
      setHasNoteContent(false);
      createChoiceMadeRef.current = false;
      setLastSaved(null);
      toast('Note cleared', 'info');
      setDeleteConfirmOpen(false);
    } catch {
      toast('Failed to delete note', 'error');
    }
  };

  const topicTitle = topic?.title || 'Topic Revision Notes';

  return (
    <div className="max-w-5xl mx-auto space-y-4 pb-12 animate-in fade-in">
      {/* Top Breadcrumb & Actions Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="p-2 text-slate-500 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition shrink-0"
            title="Go back"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-[11px] uppercase tracking-wider font-bold text-blue-600 dark:text-blue-400">
                Revision Notes
              </span>
              {lastSaved && (
                <span className="text-[11px] text-slate-400 flex items-center gap-1">
                  <Check className="w-3 h-3 text-emerald-500" /> Saved {lastSaved}
                </span>
              )}
              {saving && (
                <span className="text-[11px] text-amber-500 animate-pulse">Saving...</span>
              )}
            </div>
            <h1 className="font-extrabold text-lg sm:text-xl text-slate-900 dark:text-white truncate">
              {topicTitle}
            </h1>
          </div>
        </div>

      <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
        {hasNoteContent && <>
          <button
            type="button"
            onClick={handleEditClick}
            disabled={loading}
            className="flex items-center gap-1.5 px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
            title="Edit notes"
          >
            <Edit3 className="w-4 h-4" />
            <span>Edit</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (noteOrigin === 'ai') {
                handleEditClick();
              } else {
                setAiEditMode(false);
                setAiGeneratorOpen(true);
              }
            }}
            className="flex items-center gap-1.5 px-3 py-2 bg-gradient-to-r from-purple-600 to-blue-600 hover:from-purple-700 hover:to-blue-700 text-white rounded-xl text-xs sm:text-sm font-semibold transition shadow-xs"
            title="Generate notes with AI"
          >
            <Sparkles className="w-4 h-4 text-amber-300" />
            <span>AI Notes</span>
          </button>

          {noteId && (
            <button
              type="button"
              onClick={() => setDeleteConfirmOpen(true)}
              className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-xl transition"
              title="Clear note"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </>}
        {editingManual && <button
          type="button"
          onClick={() => saveNote(editor?.getHTML() ?? '', 'html', 'manual')}
          disabled={saving || loading || !editor}
          className="flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs sm:text-sm font-semibold transition shadow-xs disabled:opacity-50"
        >
          <Save className="w-4 h-4" />
          <span>Save</span>
        </button>}
        </div>
      </div>

      {/* Editor Container */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs overflow-hidden flex flex-col min-h-[65vh]">
        {/* Formatting Toolbar */}
        {editor && editingManual && (
          <div className="flex flex-wrap items-center gap-1 px-4 py-2 bg-slate-100/70 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 sticky top-0 z-10 backdrop-blur-md">
            <button
              type="button"
              onClick={() => editor.chain().focus().toggleBold().run()}
              className={`p-2 rounded-lg hover:bg-white dark:hover:bg-slate-700 transition ${
                editor.isActive('bold') ? 'bg-white dark:bg-slate-700 shadow-xs text-blue-600' : 'text-slate-600 dark:text-slate-300'
              }`}
              title="Bold"
            >
              <Bold className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().toggleItalic().run()}
              className={`p-2 rounded-lg hover:bg-white dark:hover:bg-slate-700 transition ${
                editor.isActive('italic') ? 'bg-white dark:bg-slate-700 shadow-xs text-blue-600' : 'text-slate-600 dark:text-slate-300'
              }`}
              title="Italic"
            >
              <Italic className="w-4 h-4" />
            </button>
            <div className="w-[1px] h-4 bg-slate-300 dark:bg-slate-700 mx-1" />
            <button
              type="button"
              onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
              className={`p-2 rounded-lg hover:bg-white dark:hover:bg-slate-700 transition ${
                editor.isActive('heading', { level: 1 }) ? 'bg-white dark:bg-slate-700 shadow-xs text-blue-600' : 'text-slate-600 dark:text-slate-300'
              }`}
              title="Heading 1"
            >
              <Heading1 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
              className={`p-2 rounded-lg hover:bg-white dark:hover:bg-slate-700 transition ${
                editor.isActive('heading', { level: 2 }) ? 'bg-white dark:bg-slate-700 shadow-xs text-blue-600' : 'text-slate-600 dark:text-slate-300'
              }`}
              title="Heading 2"
            >
              <Heading2 className="w-4 h-4" />
            </button>
            <div className="w-[1px] h-4 bg-slate-300 dark:bg-slate-700 mx-1" />
            <button
              type="button"
              onClick={() => editor.chain().focus().toggleBulletList().run()}
              className={`p-2 rounded-lg hover:bg-white dark:hover:bg-slate-700 transition ${
                editor.isActive('bulletList') ? 'bg-white dark:bg-slate-700 shadow-xs text-blue-600' : 'text-slate-600 dark:text-slate-300'
              }`}
              title="Bullet List"
            >
              <List className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().toggleOrderedList().run()}
              className={`p-2 rounded-lg hover:bg-white dark:hover:bg-slate-700 transition ${
                editor.isActive('orderedList') ? 'bg-white dark:bg-slate-700 shadow-xs text-blue-600' : 'text-slate-600 dark:text-slate-300'
              }`}
              title="Numbered List"
            >
              <ListOrdered className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().toggleCodeBlock().run()}
              className={`p-2 rounded-lg hover:bg-white dark:hover:bg-slate-700 transition ${
                editor.isActive('codeBlock') ? 'bg-white dark:bg-slate-700 shadow-xs text-blue-600' : 'text-slate-600 dark:text-slate-300'
              }`}
              title="Code Block"
            >
              <Code className="w-4 h-4" />
            </button>
            <div className="w-[1px] h-4 bg-slate-300 dark:bg-slate-700 mx-1" />
            <button
              type="button"
              onClick={() => {
                setImagePromptOpen(true);
              }}
              className="p-2 rounded-lg hover:bg-white dark:hover:bg-slate-700 transition text-slate-600 dark:text-slate-300"
              title="Insert Image by URL"
            >
              <ImageIcon className="w-4 h-4" />
            </button>
          </div>
        )}
        {/* Editor Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-8 bg-white dark:bg-slate-900 focus-within:ring-0">
          {loading && !topic ? (
            <div className="flex items-center justify-center h-48 text-slate-400">
              Loading note content...
            </div>
          ) : !hasNoteContent && !editingManual ? (
            <div className="flex min-h-[55vh] flex-col items-center justify-center gap-3 text-center">
              <BookOpen className="h-10 w-10 text-slate-300 dark:text-slate-600" />
              <div>
                <h2 className="text-lg font-semibold text-slate-800 dark:text-slate-100">No notes yet</h2>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Create revision notes for this topic.</p>
              </div>
              <button
                type="button"
                onClick={() => setCreateChoiceOpen(true)}
                className="mt-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700"
              >
                Create
              </button>
            </div>
          ) : markdownContent !== null && !editingManual ? (
            <MarkdownViewer content={markdownContent} />
          ) : (
            <EditorContent
              editor={editor}
              className="study-notes-content max-w-none min-h-[380px] outline-hidden focus:outline-hidden text-slate-800 dark:text-slate-200"
            />
          )}
        </div>
      </div>

      {/* Confirmation & AI Modals */}
      <ConfirmDialog
        isOpen={deleteConfirmOpen}
        title="Clear Revision Note?"
        message="Are you sure you want to delete all notes for this topic? This cannot be undone."
        confirmLabel="Clear Note"
        danger
        onConfirm={handleDelete}
        onCancel={() => setDeleteConfirmOpen(false)}
      />

      {createChoiceOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">Create notes</h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">Choose how you want to create notes for this topic.</p>
            <div className="mt-6 flex flex-wrap justify-end gap-3">
              <button
                type="button"
                onClick={() => setCreateChoiceOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleCreateChoice('manual')}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Create manually
              </button>
              <button
                type="button"
                onClick={() => handleCreateChoice('ai')}
                className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-700"
              >
                Create with AI
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={confirmAiEditOpen}
        title="Edit AI-generated notes?"
        message="The current note will be sent to AI with your requested changes. The saved note stays as it is until you preview and apply the revised version."
        confirmLabel="Continue with AI"
        onConfirm={handleConfirmAiEdit}
        onCancel={() => setConfirmAiEditOpen(false)}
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
    </div>
  );
};
