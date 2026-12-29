import { useState, useEffect, useRef } from 'react';
import { API_BASE } from '../utils/config';
import { canMutateStandards, resolvePostMutationSync } from '../utils/standardsGuard';

export const STANDARDS_SPECS = {
  engineering: {
    key: 'engineering',
    endpoint: '/api/engineering-standards',
    payloadKey: 'standards',
    idPrefix: 'user_',
    manageTitle: '⚙️ 공학 기준 통합 관리',
    manageDescription: '💡 공학적 기준 및 기술 지식 목록입니다. 이곳에 추가된 모든 항목은 AI 튜터의 **문제 출제, 답안 채점, 질문 답변** 시 기준 프롬프트로 병합되어 실시간 반영됩니다.',
    loadingText: '서버에서 공학 기준 데이터를 로드하는 중입니다...',
    loadErrorText: '기준 데이터를 불러오지 못했습니다.',
    emptyText: '등록된 공학 기준이 없습니다. 새로운 기준을 추가해보세요.',
    addButtonLabel: '신규 기준 추가 ➕',
    closeButtonLabel: '닫기',
    editTitle: '✏️ 공학 기준 수정',
    addTitle: '➕ 신규 공학 기준 추가',
    saveButtonLabel: '기준 저장 💾',
    colTitleHeader: '기준 제목',
    colContentHeader: '기준 내용 요약',
    colActionHeader: '관리',
    titleLabel: '기준 제목 (Topic Title)',
    titlePlaceholder: '예: MIT 응력 표현 기준',
    contentLabel: '기준 세부 내용 (Prompt Convention Text)',
    contentPlaceholder: '예:\n[🌊 침투 및 파이핑 추가 기준]:\n- 상하류 수두차가 줄어들면 동수경사와 침투수력이 감소한다.',
    deleteConfirmText: '정말 이 공학 기준을 삭제하시겠습니까?',
    deletedToast: '기준이 삭제되었습니다.',
    savedToast: '공학 기준이 저장되었습니다.',
    accent: 'violet',
    contentDisplay: 'summary',
    maxWidthClass: 'max-w-4xl',
    actionStyle: 'text',
    stickyHeader: false,
    autoFocus: true
  },
  grading: {
    key: 'grading',
    endpoint: '/api/grading-standards',
    payloadKey: 'standards',
    idPrefix: 'user_grading_',
    manageTitle: '⚙️ 채점 기준 통합 관리',
    manageDescription: '💡 주관식 답안 채점 시 반영되는 기준 목록입니다. 이곳에 추가된 모든 항목은 AI 채점관의 **채점 프롬프트**로 병합되어 실시간 반영됩니다.',
    loadingText: '서버에서 채점 기준 데이터를 로드하는 중입니다...',
    loadErrorText: '채점 기준 데이터를 불러오지 못했습니다.',
    emptyText: '등록된 채점 기준이 없습니다. 새로운 기준을 추가해보세요.',
    addButtonLabel: '신규 채점 기준 추가 ➕',
    closeButtonLabel: '닫기',
    editTitle: '✏️ 채점 기준 수정',
    addTitle: '➕ 신규 채점 기준 추가',
    saveButtonLabel: '기준 저장 💾',
    colTitleHeader: '기준 제목',
    colContentHeader: '기준 내용 요약',
    colActionHeader: '관리',
    titleLabel: '기준 제목 (Grading Criterion Title)',
    titlePlaceholder: '예: 단위 누락 감점 기준',
    contentLabel: '기준 세부 내용 (Prompt Criterion Text)',
    contentPlaceholder: '예: 계산 답안에서 최종 단위를 누락하거나 오기한 경우 부분 감점한다.',
    deleteConfirmText: '정말 이 채점 기준을 삭제하시겠습니까?',
    deletedToast: '채점 기준이 삭제되었습니다.',
    savedToast: '채점 기준이 저장되었습니다.',
    accent: 'amber',
    contentDisplay: 'summary',
    maxWidthClass: 'max-w-4xl',
    actionStyle: 'text',
    stickyHeader: false,
    autoFocus: true
  },
  generation: {
    key: 'generation',
    endpoint: '/api/generation-standards',
    payloadKey: 'standards',
    idPrefix: 'user_generation_',
    manageTitle: '⚙️ 문제생성 지침 통합 관리',
    manageDescription: '💡 AI 문제 생성 시 반영되는 지침 기준 목록입니다. 이곳에 추가된 모든 항목은 AI 출제위원의 **문제 출제 프롬프트**로 병합되어 실시간 반영됩니다.',
    loadingText: '서버에서 문제생성 지침 데이터를 로드하는 중입니다...',
    loadErrorText: '문제생성 지침 데이터를 불러오지 못했습니다.',
    emptyText: '등록된 문제생성 지침이 없습니다. 새로운 지침을 추가해보세요.',
    addButtonLabel: '신규 지침 추가 ➕',
    closeButtonLabel: '닫기',
    editTitle: '✏️ 문제생성 지침 수정',
    addTitle: '➕ 신규 문제생성 지침 추가',
    saveButtonLabel: '지침 저장 💾',
    colTitleHeader: '지침 제목',
    colContentHeader: '지침 내용 요약',
    colActionHeader: '관리',
    titleLabel: '지침 제목 (Instruction Title)',
    titlePlaceholder: '예: 공식 유도 과정 포함 출제',
    contentLabel: '지침 세부 내용 (Prompt Instruction Text)',
    contentPlaceholder: '예: 각 문제의 해설에는 핵심 원리와 실무 적용 기준을 반드시 명시하십시오.',
    deleteConfirmText: '정말 이 문제생성 지침을 삭제하시겠습니까?',
    deletedToast: '문제생성 지침이 삭제되었습니다.',
    savedToast: '문제생성 지침이 저장되었습니다.',
    accent: 'emerald',
    contentDisplay: 'summary',
    maxWidthClass: 'max-w-4xl',
    actionStyle: 'text',
    stickyHeader: false,
    autoFocus: true
  },
  lockscreen: {
    key: 'lockscreen',
    endpoint: '/api/lockscreen-standards',
    payloadKey: 'standards',
    idPrefix: 'user_lockscreen_',
    manageTitle: '⚙️ 락스크린 출제 지침 통합 관리',
    manageDescription: '💡 AI 락스크린 문제 출제 시 반영되는 지침 기준 목록입니다. 이곳에 추가된 모든 항목은 AI 출제위원의 **락스크린 문제 생성** 시 지시사항 프롬프트로 병합되어 실시간 반영됩니다.',
    loadingText: '서버에서 락스크린 출제 지침 데이터를 로드하는 중입니다...',
    loadErrorText: '락스크린 출제 지침 데이터를 불러오지 못했습니다.',
    emptyText: '등록된 락스크린 출제 지침이 없습니다. 새로운 지침을 추가해보세요.',
    addButtonLabel: '신규 지침 추가 ➕',
    closeButtonLabel: '닫기 (적용 완료)',
    editTitle: '✏️ 락스크린 출제 지침 수정',
    addTitle: '➕ 신규 락스크린 출제 지침 추가',
    saveButtonLabel: '지침 저장 💾',
    colTitleHeader: '지침 제목',
    colContentHeader: '세부 지침 내용',
    colActionHeader: '작업',
    titleLabel: '지침 제목 (Instruction Title)',
    titlePlaceholder: '예: 공식, 기준, 숫자 중심 출제',
    contentLabel: '지침 세부 내용 (Prompt Instruction Text)',
    contentPlaceholder: '예:\n락스크린 문제는 반드시 공식(수식 매칭, 변수 정의, 비례 관계 등), 설계 및 시공 기준(KDS 등), 그리고 구체적인 수치/숫자값만 질문 대상으로 삼으십시오.',
    deleteConfirmText: '정말 이 락스크린 출제 지침을 삭제하시겠습니까?',
    deletedToast: '락스크린 출제 지침이 삭제되었습니다.',
    savedToast: '락스크린 출제 지침이 저장되었습니다.',
    accent: 'indigo',
    contentDisplay: 'full',
    maxWidthClass: 'max-w-4xl',
    actionStyle: 'icon',
    stickyHeader: false,
    autoFocus: true
  },
  other: {
    key: 'other',
    // Intentionally shares /api/engineering-standards (preserves exact existing backend contract)
    endpoint: '/api/engineering-standards',
    payloadKey: 'standards',
    idPrefix: 'user_other_',
    manageTitle: '⚙️ 기타 AI 튜터 & 내부 시스템 지침 통합 관리',
    manageDescription: '💡 공학 판단, 채점, 검증, 문제생성, 락스크린 외에 **기타 AI 튜터 답변 양식, 수식 서식, 유기적 지식 연결 및 시스템 내부 동작**에 적용되는 지침 기준 목록입니다. 이곳에 수정/추가된 모든 항목은 AI 튜터 및 시스템 기본 지침으로 실시간 반영됩니다.',
    loadingText: '서버에서 기타 지침 데이터를 로드하는 중입니다...',
    loadErrorText: '기타 지침 데이터를 불러오지 못했습니다.',
    emptyText: '등록된 기타 지침이 없습니다. 새로운 지침을 추가해보세요.',
    addButtonLabel: '신규 기타지침 추가 ➕',
    closeButtonLabel: '닫기 (적용 완료)',
    editTitle: '✏️ 기타 지침 수정',
    addTitle: '➕ 신규 기타 지침 추가',
    saveButtonLabel: '지침 저장 💾',
    colTitleHeader: '지침 제목',
    colContentHeader: '세부 지침 내용',
    colActionHeader: '작업',
    titleLabel: '지침 제목 (Instruction Title)',
    titlePlaceholder: '예: 수식 및 서식 지침',
    contentLabel: '지침 세부 내용 (Prompt Instruction Text)',
    contentPlaceholder: '예: 답변 서식 및 구성은 가독성을 고려하여 최적의 형태로 작성하십시오.',
    deleteConfirmText: '정말 이 기타 지침을 삭제하시겠습니까?',
    deletedToast: '기타 지침이 삭제되었습니다.',
    savedToast: '기타 지침이 저장되었습니다.',
    accent: 'teal',
    contentDisplay: 'full',
    maxWidthClass: 'max-w-5xl',
    actionStyle: 'icon',
    stickyHeader: true,
    autoFocus: false
  },
  topicInstructions: {
    key: 'topicInstructions',
    dynamicTopic: true,
    payloadKey: 'instructions',
    idPrefix: 'topic_instruction_',
    manageTitle: '⚙️ 토픽 전용 출제 지침 통합 관리',
    manageDescription: '💡 현재 선택된 토픽에만 적용되는 전용 문제 출제 지침입니다.',
    loadingText: '서버에서 토픽 전용 출제 지침 데이터를 로드하는 중입니다...',
    loadErrorText: '토픽 전용 출제 지침을 불러오지 못했습니다.',
    emptyText: '등록된 토픽 전용 출제 지침이 없습니다. 새로운 지침을 추가해보세요.',
    addButtonLabel: '신규 지침 추가 ➕',
    closeButtonLabel: '닫기',
    editTitle: '✏️ 토픽 전용 출제 지침 수정',
    addTitle: '➕ 신규 토픽 전용 출제 지침 추가',
    saveButtonLabel: '지침 저장 💾',
    colTitleHeader: '지침 제목',
    colContentHeader: '지침 내용 요약',
    colActionHeader: '관리',
    titleLabel: '지침 제목 (Instruction Title)',
    titlePlaceholder: '예: 해당 토픽 출제 강조 사항',
    contentLabel: '지침 세부 내용 (Prompt Instruction Text)',
    contentPlaceholder: '예: 이 토픽에서는 설계 가정과 한계 조건을 우선적으로 질문하십시오.',
    deleteConfirmText: '정말 이 토픽 출제 지침을 삭제하시겠습니까?',
    deletedToast: '토픽 출제 지침이 삭제되었습니다.',
    savedToast: '토픽 출제 지침이 저장되었습니다.',
    accent: 'amber',
    contentDisplay: 'summary',
    maxWidthClass: 'max-w-4xl',
    actionStyle: 'text',
    stickyHeader: false,
    autoFocus: true
  }
};

/**
 * Reusable CRUD hook for one standards/instructions management modal pair.
 * Always call explicitly once per spec at the top level of App().
 */
export function useStandardsManager(spec, { showNotification, getActiveTopic } = {}) {
  const [showManage, setShowManage] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const [items, setItems] = useState([]);
  const [editingItem, setEditingItem] = useState(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [editingContent, setEditingContent] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(false);
  const titleRef = useRef(null);
  const contentRef = useRef(null);
  const requestTokenRef = useRef(0);
  const loadedUrlRef = useRef(null);
  const activeUrlRef = useRef(null);

  useEffect(() => {
    if (showEdit && spec.autoFocus) {
      const timer = setTimeout(() => {
        if (titleRef.current) {
          titleRef.current.focus();
          titleRef.current.select();
        }
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [showEdit, spec.autoFocus]);

  const resolveEndpoint = () => {
    if (!spec.dynamicTopic) return `${API_BASE}${spec.endpoint}`;
    const activeTopic = typeof getActiveTopic === 'function' ? getActiveTopic() : null;
    if (!activeTopic?.id) return null;
    return `${API_BASE}/api/topics/${activeTopic.id}/instructions`;
  };

  const openManage = async () => {
    const url = resolveEndpoint();
    if (!url) {
      if (showNotification) showNotification('선택된 토픽이 없습니다.', 'error');
      return;
    }
    const token = ++requestTokenRef.current;
    activeUrlRef.current = url;
    loadedUrlRef.current = null;
    setItems([]);
    setHasLoaded(false);
    setShowManage(true);
    setIsLoading(true);
    try {
      const res = await fetch(url);
      if (token !== requestTokenRef.current) return;
      if (!res.ok) throw new Error(spec.loadErrorText);
      const data = await res.json();
      if (token !== requestTokenRef.current) return;
      setItems(data[spec.payloadKey] || []);
      loadedUrlRef.current = url;
      setHasLoaded(true);
    } catch (err) {
      if (token !== requestTokenRef.current) return;
      console.error(err);
      if (showNotification) showNotification(err.message, 'error');
    } finally {
      if (token === requestTokenRef.current) {
        setIsLoading(false);
      }
    }
  };

  const refreshCurrentEndpoint = async (url) => {
    const refreshToken = ++requestTokenRef.current;
    try {
      const res = await fetch(url);
      if (refreshToken !== requestTokenRef.current) return;
      if (!res.ok) throw new Error(spec.loadErrorText);
      const data = await res.json();
      if (refreshToken !== requestTokenRef.current) return;
      setItems(data[spec.payloadKey] || []);
      loadedUrlRef.current = url;
      setHasLoaded(true);
    } catch (err) {
      if (refreshToken !== requestTokenRef.current) return;
      console.warn('[useStandardsManager] post-mutation refresh failed:', err?.message || err);
      loadedUrlRef.current = null;
      setHasLoaded(false);
    } finally {
      if (refreshToken === requestTokenRef.current) {
        setIsLoading(false);
      }
    }
  };

  const closeManage = () => setShowManage(false);

  const openAdd = () => {
    if (!hasLoaded) {
      if (showNotification) showNotification('목록을 불러온 후에만 수정/저장할 수 있습니다.', 'error');
      return;
    }
    setEditingItem(null);
    setEditingTitle('');
    setEditingContent('');
    setShowEdit(true);
  };

  const openEdit = (item) => {
    if (!hasLoaded) {
      if (showNotification) showNotification('목록을 불러온 후에만 수정/저장할 수 있습니다.', 'error');
      return;
    }
    setEditingItem(item);
    setEditingTitle(item.title || '');
    setEditingContent(item.content || '');
    setShowEdit(true);
  };

  const closeEdit = () => setShowEdit(false);

  const deleteItem = async (id) => {
    const url = resolveEndpoint();
    if (!url) return;
    if (!canMutateStandards({ hasLoaded, loadedUrl: loadedUrlRef.current, targetUrl: url })) {
      if (showNotification) showNotification('목록을 불러온 후에만 수정/저장할 수 있습니다.', 'error');
      return;
    }
    if (!window.confirm(spec.deleteConfirmText)) return;
    const updatedList = items.map((s) => (s.id === id ? { ...s, isDeleted: true } : s));
    const token = requestTokenRef.current;
    setIsSaving(true);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [spec.payloadKey]: updatedList })
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || '삭제 저장에 실패했습니다.');
      }
      const syncAction = resolvePostMutationSync({
        postToken: token,
        currentToken: requestTokenRef.current,
        activeUrl: activeUrlRef.current,
        postUrl: url,
      });
      if (syncAction === 'apply') {
        setItems(updatedList);
      } else if (syncAction === 'refresh') {
        await refreshCurrentEndpoint(url);
      }
      if (showNotification) showNotification(spec.deletedToast, 'success');
    } catch (err) {
      console.error(err);
      if (showNotification) showNotification(err.message, 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const saveEdit = async () => {
    const url = resolveEndpoint();
    if (!url) {
      if (showNotification) showNotification('선택된 토픽이 없습니다.', 'error');
      return;
    }
    if (!canMutateStandards({ hasLoaded, loadedUrl: loadedUrlRef.current, targetUrl: url })) {
      if (showNotification) showNotification('목록을 불러온 후에만 수정/저장할 수 있습니다.', 'error');
      return;
    }
    if (!editingTitle.trim()) {
      if (showNotification) showNotification('제목을 입력해주세요.', 'error');
      return;
    }
    if (!editingContent.trim()) {
      if (showNotification) showNotification('내용을 입력해주세요.', 'error');
      return;
    }

    let updatedList;
    if (editingItem) {
      updatedList = items.map((s) =>
        s.id === editingItem.id ? { ...s, title: editingTitle, content: editingContent } : s
      );
    } else {
      const newId = spec.idPrefix + Math.random().toString(36).substring(2, 9);
      updatedList = [...items, { id: newId, title: editingTitle, content: editingContent }];
    }

    const token = requestTokenRef.current;
    setIsSaving(true);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [spec.payloadKey]: updatedList })
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || '저장에 실패했습니다.');
      }
      const syncAction = resolvePostMutationSync({
        postToken: token,
        currentToken: requestTokenRef.current,
        activeUrl: activeUrlRef.current,
        postUrl: url,
      });
      if (syncAction === 'apply') {
        setItems(updatedList);
        setShowEdit(false);
      } else if (syncAction === 'refresh') {
        setShowEdit(false);
        await refreshCurrentEndpoint(url);
      }
      if (showNotification) showNotification(spec.savedToast, 'success');
    } catch (err) {
      console.error(err);
      if (showNotification) showNotification(err.message, 'error');
    } finally {
      setIsSaving(false);
    }
  };

  return {
    spec,
    showManage,
    showEdit,
    items,
    editingItem,
    editingTitle,
    editingContent,
    setEditingTitle,
    setEditingContent,
    isSaving,
    isLoading,
    hasLoaded,
    titleRef,
    contentRef,
    openManage,
    closeManage,
    openAdd,
    openEdit,
    closeEdit,
    deleteItem,
    saveEdit
  };
}
