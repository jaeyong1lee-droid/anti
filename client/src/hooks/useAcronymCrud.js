import { API_BASE } from '../utils/config';
import { parseAcronymContent } from '../utils/tableParsers';

export function useAcronymCrud({
  acronymKeywordIndices,
  activeAnswerPopupData,
  allTopics,
  formulaAcronyms,
  getStageModel,
  handleSaveFormulaAcronyms,
  setAcronymKeywordIndices,
  setAcronymKeywordInputs,
  setActiveAnswerPopupData,
  setFormulaAcronyms,
  showNotification
}) {
  const getAcronymRows = (content) => {
    if (!content) return [];
    if (content.includes('|')) {
      const lines = content.split('\n');
      const rows = [];
      for (const line of lines) {
        if (!line.includes('|')) continue;
        let cleanLine = line.trim();
        if (cleanLine.startsWith('|')) cleanLine = cleanLine.substring(1);
        if (cleanLine.endsWith('|')) cleanLine = cleanLine.substring(0, cleanLine.length - 1);
        const parts = cleanLine.split('|').map(p => {
          if (!p) return '';
          let res = p;
          if (res.startsWith(' ')) res = res.substring(1);
          if (res.endsWith(' ')) res = res.substring(0, res.length - 1);
          return res;
        });
        if (parts.length < 3) continue;
        const col1 = parts[0];
        const col2 = parts[1];
        const col3 = parts[2];
        if (col1 === '두문자' || col1 === '두' || col1.includes('---')) continue;
        rows.push({
          acronym: col1,
          word: col2,
          description: col3
        });
      }
      if (rows.length > 0) return rows;
    }

    // Fallback parser for old bullet points
    const rows = [];
    const lines = content.split('\n');
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.startsWith('•') || trimmed.startsWith('-') || trimmed.startsWith('*')) {
        const match = trimmed.match(/^[•\-*]\s*([^(:\s]+)\s*\(([^)]+)\)\s*:\s*(.+)$/);
        if (match) {
          rows.push({
            acronym: match[1].trim(),
            word: match[2].trim(),
            description: match[3].trim()
          });
        } else {
          const colonIndex = trimmed.indexOf(':');
          if (colonIndex !== -1) {
            const left = trimmed.substring(1, colonIndex).trim();
            const right = trimmed.substring(colonIndex + 1).trim();
            rows.push({
              acronym: left[0] || '',
              word: left,
              description: right
            });
          }
        }
      }
    }
    return rows;
  };

  const handleMoveAcronymRow = async (acronymId, rowIdx, direction) => {
    const acronymIdx = formulaAcronyms.findIndex(item => item.id === acronymId);
    if (acronymIdx === -1) return;
    const updated = [...formulaAcronyms];
    const ac = updated[acronymIdx];
    const rows = getAcronymRows(ac.content);
    if (rows.length === 0) {
      showNotification('앞글자 표 파싱 실패: 마크다운 표 형태가 잘못되었습니다.', 'warning');
      return;
    }

    const targetIdx = direction === 'up' ? rowIdx - 1 : rowIdx + 1;
    if (targetIdx < 0 || targetIdx >= rows.length) return;

    // Swap rows
    const temp = rows[rowIdx];
    rows[rowIdx] = rows[targetIdx];
    rows[targetIdx] = temp;

    const newAcronymLetters = rows.map(r => r.acronym).join('');
    const sentenceMatch = ac.content.match(/^연상문장:\s*([^\n]+)/m);
    const existingSentence = sentenceMatch ? sentenceMatch[1].trim() : '';

    // First update: swap rows instantly with a loading message on the sentence
    let tempContent = `두문자: ${newAcronymLetters}\n`;
    tempContent += `연상문장: (연상문장 생성 중...)\n`;
    tempContent += `| 두문자 | 암기단어 | 설명 |\n`;
    tempContent += `| :---: | :---: | :--- |\n`;
    for (const r of rows) {
      tempContent += `| ${r.acronym} | ${r.word} | ${r.description} |\n`;
    }

    updated[acronymIdx] = { ...ac, content: tempContent.trim() };
    setFormulaAcronyms(updated);

    // Call LLM in background to generate new sentence containing the topic title/keyword
    try {
      const itemsText = rows.map((r, i) => `${i+1}. 두문자: ${r.acronym}, 암기단어: ${r.word}, 설명: ${r.description}`).join('\n');
      const prompt = `토픽 제목: "${ac.title}"\n` +
        `새로운 두문자 조합: "${newAcronymLetters}"\n` +
        `각 항목 정보:\n${itemsText}\n\n` +
        `요청: 위의 두문자 조합과 항목 정보, 그리고 토픽 제목을 바탕으로 암기하기 가장 쉬운 짧고 직관적인 연상문장(한 줄)을 한국어로 창작해줘.\n` +
        `필수 조건:\n` +
        `1. 문장 내에 반드시 토픽 제목(또는 토픽 제목을 상징하는 핵심 키워드/단어. 예: '부등침하'의 경우 '부등' 혹은 '부등침하')을 자연스럽게 포함해야 함.\n` +
        `2. 두문자 결합 규칙 (핵심 - 매우 중요): 두문자 조합("${newAcronymLetters}")에서 글자들이 연속될 때, 가능한 한 2글자 이상씩 서로 합쳐서 의미 있는 단어나 구(예: "지지", "오용", "차단", "배치" 등)로 묶어서 연상문장에 포함시켜야 합니다. 개별 한 글자씩 따로 쪼개어 연상문장에 넣지 말고, 적어도 두 글자 이상을 합친 단어 형태로 묶어서 쌍따옴표를 씌우십시오. (예: "지"와 "지"를 따로 쓰는 것 대신 "지지"로 합치고, "오"와 "용"을 따로 쓰는 대신 "오용"으로 합쳐서 연상문장을 구성함)\n` +
        `3. 누락 금지: 새로운 두문자 조합("${newAcronymLetters}")의 모든 글자는 단 하나도 누락되지 않고 반드시 문장 속 쌍따옴표 안에 결합된 단어로 포함되어야 합니다.\n` +
        `4. 오직 생성된 연상문장 1줄만 반환하고, 양쪽 끝의 따옴표나 '연상문장:' 접두사, 다른 불필요한 설명은 일절 덧붙이지 마십시오.`;

      const res = await fetch(`${API_BASE}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          preferredModel: getStageModel('tutor'),
          history: [],
          message: prompt,
          image: null
        })
      });

      const data = await res.json();
      if (res.ok && data.text) {
        let cleanSentence = data.text.trim();
        // Clean any leading/trailing quotes or prefix
        cleanSentence = cleanSentence.replace(/^연상문장:\s*/, '').replace(/^"|"$/g, '').trim();

        let finalContent = `두문자: ${newAcronymLetters}\n`;
        finalContent += `연상문장: ${cleanSentence}\n`;
        finalContent += `| 두문자 | 암기단어 | 설명 |\n`;
        finalContent += `| :---: | :---: | :--- |\n`;
        for (const r of rows) {
          finalContent += `| ${r.acronym} | ${r.word} | ${r.description} |\n`;
        }

        const freshAcronyms = [...formulaAcronyms];
        const freshIdx = freshAcronyms.findIndex(item => item.id === acronymId);
        if (freshIdx !== -1) {
          freshAcronyms[freshIdx] = { ...freshAcronyms[freshIdx], content: finalContent.trim() };
          setFormulaAcronyms(freshAcronyms);
          await handleSaveFormulaAcronyms(freshAcronyms, false);
          showNotification('순서 변경 및 연상문장 자동 재구성이 완료되었습니다.', 'success');
        }
      } else {
        throw new Error('LLM response error');
      }
    } catch (err) {
      console.warn('Failed to auto-regenerate sentence:', err);
      // Restore previous sentence if generation fails
      let restoreContent = `두문자: ${newAcronymLetters}\n`;
      if (existingSentence) {
        restoreContent += `연상문장: ${existingSentence}\n`;
      }
      restoreContent += `| 두문자 | 암기단어 | 설명 |\n`;
      restoreContent += `| :---: | :---: | :--- |\n`;
      for (const r of rows) {
        restoreContent += `| ${r.acronym} | ${r.word} | ${r.description} |\n`;
      }
      const freshAcronyms = [...formulaAcronyms];
      const freshIdx = freshAcronyms.findIndex(item => item.id === acronymId);
      if (freshIdx !== -1) {
        freshAcronyms[freshIdx] = { ...freshAcronyms[freshIdx], content: restoreContent.trim() };
        setFormulaAcronyms(freshAcronyms);
        await handleSaveFormulaAcronyms(freshAcronyms, false);
      }
    }
  };

  const handleAddAcronymRow = async (acronymId) => {
    const acronymIdx = formulaAcronyms.findIndex(item => item.id === acronymId);
    if (acronymIdx === -1) return;
    const updated = [...formulaAcronyms];
    const ac = updated[acronymIdx];
    const rows = getAcronymRows(ac.content);

    rows.push({ acronym: '새', word: '새 암기단어', description: '새 설명' });

    const newAcronymLetters = rows.map(r => r.acronym).join('');
    const sentenceMatch = ac.content.match(/^연상문장:\s*([^\n]+)/m);
    const existingSentence = sentenceMatch ? sentenceMatch[1].trim() : '';

    let newContent = `두문자: ${newAcronymLetters}\n`;
    if (existingSentence) {
      newContent += `연상문장: ${existingSentence}\n`;
    }
    newContent += `| 두문자 | 암기단어 | 설명 |\n`;
    newContent += `| :---: | :---: | :--- |\n`;
    for (const r of rows) {
      newContent += `| ${r.acronym} | ${r.word} | ${r.description} |\n`;
    }

    updated[acronymIdx] = { ...ac, content: newContent.trim() };
    setFormulaAcronyms(updated);
    await handleSaveFormulaAcronyms(updated, false);
  };

  const handleDeleteAcronymRow = async (acronymId, rowIdx) => {
    const acronymIdx = formulaAcronyms.findIndex(item => item.id === acronymId);
    if (acronymIdx === -1) return;
    const updated = [...formulaAcronyms];
    const ac = updated[acronymIdx];
    const rows = getAcronymRows(ac.content);
    if (rows.length <= 1) {
      showNotification('최소 한 개의 행은 유지되어야 합니다.', 'warning');
      return;
    }

    rows.splice(rowIdx, 1);

    const newAcronymLetters = rows.map(r => r.acronym).join('');
    const sentenceMatch = ac.content.match(/^연상문장:\s*([^\n]+)/m);
    const existingSentence = sentenceMatch ? sentenceMatch[1].trim() : '';

    let newContent = `두문자: ${newAcronymLetters}\n`;
    if (existingSentence) {
      newContent += `연상문장: ${existingSentence}\n`;
    }
    newContent += `| 두문자 | 암기단어 | 설명 |\n`;
    newContent += `| :---: | :---: | :--- |\n`;
    for (const r of rows) {
      newContent += `| ${r.acronym} | ${r.word} | ${r.description} |\n`;
    }

    updated[acronymIdx] = { ...ac, content: newContent.trim() };
    setFormulaAcronyms(updated);
    await handleSaveFormulaAcronyms(updated, false);
  };

  const handleUpdateAcronymRowCell = async (acronymId, rowIdx, field, value) => {
    const acronymIdx = formulaAcronyms.findIndex(item => item.id === acronymId);
    if (acronymIdx === -1) return;
    const updated = [...formulaAcronyms];
    const ac = updated[acronymIdx];
    const rows = getAcronymRows(ac.content);
    if (rows.length === 0) {
      showNotification('앞글자 표 파싱 실패: 마크다운 표 형태가 잘못되었습니다.', 'warning');
      return;
    }

    if (field === 'combined') {
      const colonIndex = value.indexOf(':');
      if (colonIndex !== -1) {
        rows[rowIdx].word = value.substring(0, colonIndex).trim();
        rows[rowIdx].description = value.substring(colonIndex + 1).trim();
      } else {
        rows[rowIdx].word = value.trim();
        rows[rowIdx].description = '';
      }
    } else {
      rows[rowIdx][field] = value;
    }

    const newAcronymLetters = rows.map(r => r.acronym).join('');
    const sentenceMatch = ac.content.match(/^연상문장:\s*([^\n]+)/m);
    const existingSentence = sentenceMatch ? sentenceMatch[1].trim() : '';

    let newContent = `두문자: ${newAcronymLetters}\n`;
    if (existingSentence) {
      newContent += `연상문장: ${existingSentence}\n`;
    }
    newContent += `| 두문자 | 암기단어 | 설명 |\n`;
    newContent += `| :---: | :---: | :--- |\n`;
    for (const r of rows) {
      newContent += `| ${r.acronym || ' '} | ${r.word || ' '} | ${r.description || ' '} |\n`;
    }

    updated[acronymIdx] = { ...ac, content: newContent.trim() };
    setFormulaAcronyms(updated);
    await handleSaveFormulaAcronyms(updated, false);
  };

  const handleUpdateAcronymSentence = async (acronymId, newSentence) => {
    const acronymIdx = formulaAcronyms.findIndex(item => item.id === acronymId);
    if (acronymIdx === -1) return;
    const updated = [...formulaAcronyms];
    const ac = updated[acronymIdx];
    const rows = getAcronymRows(ac.content);
    if (rows.length === 0) {
      showNotification('앞글자 표 파싱 실패: 마크다운 표 형태가 잘못되었습니다.', 'warning');
      return;
    }

    const acronymHeaderMatch = ac.content.match(/^두문자:\s*([^\n]+)/m);
    const acronymHeaderText = acronymHeaderMatch ? acronymHeaderMatch[1].trim() : rows.map(r => r.acronym).join('');

    let newContent = `두문자: ${acronymHeaderText}\n`;
    newContent += `연상문장: ${newSentence}\n`;
    newContent += `| 두문자 | 암기단어 | 설명 |\n`;
    newContent += `| :---: | :---: | :--- |\n`;
    for (const r of rows) {
      newContent += `| ${r.acronym || ' '} | ${r.word || ' '} | ${r.description || ' '} |\n`;
    }

    updated[acronymIdx] = { ...ac, content: newContent.trim() };
    setFormulaAcronyms(updated);
    await handleSaveFormulaAcronyms(updated, false);
  };

  const handleAddAcronymKeyword = async (acronymId, keyword, title, currentContent) => {
    const acronymIdx = formulaAcronyms.findIndex(item => item.id === acronymId);
    if (acronymIdx === -1) return;

    showNotification(`[${keyword}] 키워드 추가 및 재분석을 시작했습니다.`, 'info');

    // Set isLoading state on the card to show loading pulse/spinner
    const updated = [...formulaAcronyms];
    updated[acronymIdx] = { ...updated[acronymIdx], isLoading: true };
    setFormulaAcronyms(updated);

    if (activeAnswerPopupData && activeAnswerPopupData.type === 'acronym' && activeAnswerPopupData.content.id === acronymId) {
      setActiveAnswerPopupData({
        ...activeAnswerPopupData,
        content: updated[acronymIdx]
      });
    }

    try {
      const prompt = `[키워드추가]\n토픽: ${title}\n기존 두문자표 내용:\n${currentContent}\n\n추가할 키워드: ${keyword}`;

      const res = await fetch(`${API_BASE}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          preferredModel: getStageModel('tutor'),
          history: [],
          message: prompt,
          image: null,
          acronymMode: true
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '답변 생성 실패');

      const newContent = data.text.trim();

      const freshAcronyms = [...formulaAcronyms];
      const freshIdx = freshAcronyms.findIndex(item => item.id === acronymId);
      if (freshIdx !== -1) {
        freshAcronyms[freshIdx] = {
          ...freshAcronyms[freshIdx],
          content: newContent,
          isLoading: false
        };
        setFormulaAcronyms(freshAcronyms);
        if (activeAnswerPopupData && activeAnswerPopupData.type === 'acronym' && activeAnswerPopupData.content.id === acronymId) {
          setActiveAnswerPopupData({
            ...activeAnswerPopupData,
            content: freshAcronyms[freshIdx]
          });
        }
        await handleSaveFormulaAcronyms(freshAcronyms, false);
        showNotification('키워드가 추가되었고, 새로운 두문자 조합과 연상문장이 적용되었습니다.', 'success');
      }
    } catch (err) {
      showNotification(`키워드 추가 실패: ${err.message}`, 'error');
      const freshAcronyms = [...formulaAcronyms];
      const freshIdx = freshAcronyms.findIndex(item => item.id === acronymId);
      if (freshIdx !== -1) {
        freshAcronyms[freshIdx] = {
          ...freshAcronyms[freshIdx],
          isLoading: false
        };
        setFormulaAcronyms(freshAcronyms);
        if (activeAnswerPopupData && activeAnswerPopupData.type === 'acronym' && activeAnswerPopupData.content.id === acronymId) {
          setActiveAnswerPopupData({
            ...activeAnswerPopupData,
            content: freshAcronyms[freshIdx]
          });
        }
      }
    }
  };

  const getAcronymRecommendKeywords = (ac) => {
    const list = [];
    // 1. matching topic keywords from DB
    const matchingTopic = allTopics.find(t => t.title === ac.title);
    if (matchingTopic && matchingTopic.keywords) {
      matchingTopic.keywords.split(',').forEach(k => {
        const trimmed = k.trim();
        if (trimmed) list.push(trimmed);
      });
    }

    // 2. dynamically match related topics from allTopics based on title
    const normalizedTitle = (ac.title || '').replace(/\s+/g, '').toLowerCase();
    allTopics.forEach(t => {
      if (!t || t.id === matchingTopic?.id) return;
      const tNorm = (t.title || '').replace(/\s+/g, '').toLowerCase();
      if (tNorm && (normalizedTitle.includes(tNorm) || tNorm.includes(normalizedTitle))) {
        if (t.keywords) {
          t.keywords.split(',').forEach(k => {
            const trimmed = k.trim();
            if (trimmed) list.push(trimmed);
          });
        }
      }
    });

    // 3. dynamically extract keyword tokens from acronym title
    if (ac.title) {
      ac.title.split(/[\s,()\/·+_\-[\]{}]+/).forEach(tok => {
        const trimmed = tok.trim();
        if (trimmed.length >= 2) list.push(trimmed);
      });
    }

    // Deduplicate
    const uniqueCandidates = Array.from(new Set(list));

    // 3. Extract existing words in the acronym table to filter them out
    const existingNormalizedWords = new Set();
    const normalize = s => (s || '').replace(/\s+/g, '').toLowerCase();

    try {
      const parsed = parseAcronymContent(ac.content);
      if (parsed && Array.isArray(parsed.rows)) {
        parsed.rows.forEach(r => {
          if (r.word) {
            existingNormalizedWords.add(normalize(r.word));
          }
        });
      }
    } catch (e) {} // anti-lens: ok non-fatal fallback guard

    // Filter out candidates that already exist in the table (by normalized match)
    let filteredCandidates = uniqueCandidates.filter(candidate => {
      const normalizedCandidate = normalize(candidate);
      return !existingNormalizedWords.has(normalizedCandidate);
    });

    // 4. Fallbacks - ONLY if we still have absolutely no keywords to recommend
    if (filteredCandidates.length === 0) {
      const fallbacks = ['투수계수', '전단강도', '과잉간극수압', '사면안정', '압밀도', '유효응력', '주동토압', '극한지지력', '점착력'];
      const filteredFallbacks = fallbacks.filter(candidate => {
        const normalizedCandidate = normalize(candidate);
        return !existingNormalizedWords.has(normalizedCandidate);
      });
      filteredCandidates = filteredFallbacks;
    }

    return filteredCandidates;
  };

  const handleRecommendKeywordClick = (ac) => {
    const recs = getAcronymRecommendKeywords(ac);
    if (recs.length === 0) return;
    
    const currIdx = acronymKeywordIndices[ac.id] !== undefined ? acronymKeywordIndices[ac.id] : 0;
    const nextIdx = (currIdx + 1) % recs.length;
    const recommendedWord = recs[currIdx];

    setAcronymKeywordInputs(prev => ({
      ...prev,
      [ac.id]: recommendedWord
    }));
    setAcronymKeywordIndices(prev => ({
      ...prev,
      [ac.id]: nextIdx
    }));
  };

  const handleDeleteAcronymCard = async (acronymId, title, targetWindow = window) => {
    if (targetWindow.confirm(`[${title}] 앞글자를 필수암기 리스트에서 삭제하시겠습니까?`)) {
      const updated = formulaAcronyms.filter(x => x.id !== acronymId);
      setFormulaAcronyms(updated);
      await handleSaveFormulaAcronyms(updated, false);
      showNotification(`[${title}] 앞글자가 삭제되었습니다.`, 'info');
    }
  };

  const handleRegenerateAcronym = async (acronymId) => {
    const acronymIdx = formulaAcronyms.findIndex(item => item.id === acronymId);
    if (acronymIdx === -1) return;
    const ac = formulaAcronyms[acronymIdx];
    const topic = ac.title;
    const rows = getAcronymRows(ac.content);
    const count = rows.length > 0 ? rows.length : 4;
    const originalContent = ac.content;

    // 현재 생성된 데이터 소거 및 로딩 상태 설정
    setFormulaAcronyms(prev => prev.map(item => {
      if (item.id === acronymId) {
        return { ...item, content: '', isLoading: true };
      }
      return item;
    }));

    if (activeAnswerPopupData && activeAnswerPopupData.type === 'acronym' && activeAnswerPopupData.content.id === acronymId) {
      setActiveAnswerPopupData(prev => ({
        ...prev,
        content: { ...prev.content, content: '', isLoading: true }
      }));
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 45000); // 45s safety timeout

    try {
      const query = `[완전재생성]\n"${topic}" 토픽에 대한 앞글자(두문자) 암기법을 완전히 처음부터 새로 작성해줘. 총 ${count}개 항목으로 구성해줘. 기존의 두문자나 암기단어에 구애받지 말고, 지반공학 기술사 시험에 부합하는 최고의 암기 효율을 가진 완전히 새로운 두문자, 암기단어, 매칭설명, 연상문장을 창작해줘.`;

      const res = await fetch(`${API_BASE}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          preferredModel: getStageModel('tutor'),
          history: [],
          message: query,
          image: null,
          acronymMode: true
        })
      });

      clearTimeout(timeoutId);

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '앞글자 완전재생성 실패');

      let aiText = data.text || '';
      
      let parsedTitle = topic;
      const titleMatch = aiText.match(/^제목:\s*([^\n]+)/m);
      if (titleMatch) {
        parsedTitle = titleMatch[1].trim();
        aiText = aiText.replace(/^제목:[^\n]*\n?/m, '');
      }

      const finalContent = aiText.trim();

      setFormulaAcronyms(prev => prev.map((item) => {
        if (item.id === acronymId) {
          return {
            ...item,
            title: parsedTitle,
            content: finalContent,
            isLoading: false
          };
        }
        return item;
      }));

      const updatedList = formulaAcronyms.map((item) => {
        if (item.id === acronymId) {
          return {
            ...item,
            title: parsedTitle,
            content: finalContent,
            isLoading: false
          };
        }
        return item;
      });
      await handleSaveFormulaAcronyms(updatedList, false);

      if (activeAnswerPopupData && activeAnswerPopupData.type === 'acronym' && activeAnswerPopupData.content.id === acronymId) {
        setActiveAnswerPopupData(prev => ({
          ...prev,
          title: parsedTitle,
          content: { ...prev.content, title: parsedTitle, content: finalContent, isLoading: false }
        }));
      }

      showNotification(`[${parsedTitle}] 앞글자 암기법이 완전히 새로 생성되었습니다!`, 'success');
    } catch (err) {
      clearTimeout(timeoutId);
      console.error('Failed to regenerate acronym:', err);
      const errMsg = err.name === 'AbortError' ? '요청 시간이 초과되었습니다 (45초 제한).' : err.message;
      showNotification(`완전변경 실패: ${errMsg}`, 'error');

      setFormulaAcronyms(prev => prev.map((item) => {
        if (item.id === acronymId) {
          return { ...item, content: originalContent, isLoading: false };
        }
        return item;
      }));

      if (activeAnswerPopupData && activeAnswerPopupData.type === 'acronym' && activeAnswerPopupData.content.id === acronymId) {
        setActiveAnswerPopupData(prev => ({
          ...prev,
          content: { ...prev.content, content: originalContent, isLoading: false }
        }));
      }
    }
  };

  const handleOptimizeAcronym = async (acronymId) => {
    const acronymIdx = formulaAcronyms.findIndex(item => item.id === acronymId);
    if (acronymIdx === -1) return;
    const updated = [...formulaAcronyms];
    const ac = updated[acronymIdx];
    const rows = getAcronymRows(ac.content);
    if (rows.length === 0) {
      showNotification('재조합을 실행할 수 없습니다: 테이블 형식 또는 행이 존재하지 않습니다.', 'warning');
      return;
    }

    // Show inline optimizing loading status on card
    setFormulaAcronyms(prev => prev.map((item) => {
      if (item.id === acronymId) {
        return { ...item, isOptimizing: true };
      }
      return item;
    }));

    if (activeAnswerPopupData && activeAnswerPopupData.type === 'acronym' && activeAnswerPopupData.content.id === acronymId) {
      setActiveAnswerPopupData(prev => ({
        ...prev,
        content: { ...prev.content, isOptimizing: true }
      }));
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 45000); // 45s safety timeout

    try {
      const currentCombination = rows.map(r => r.acronym).join('');
      // Shuffle the rows so the LLM doesn't bias towards the current order
      const shuffledRows = [...rows].sort(() => Math.random() - 0.5);
      const itemsStr = shuffledRows.map(r => `- 기존두문자키워드: "${r.acronym}", 암기단어: "${r.word}", 설명: "${r.description}"`).join('\n');
      
      const query = `다음 두문자 암기 카드에 대해, 사용자가 입력/수정한 **'암기단어'를 고정 키워드(Keyword)**로 삼아서 지반공학 기술사 시험에 부합하는 전문적이고 상세한 **'매칭설명 (설명)'을 새로 작성 및 수정**하여 마크다운 표를 재구성하십시오.

[매우 중요한 지침]:
1. **암기단어 고정 및 정돈**: 표의 '암기단어' 열은 아래 제시된 대상 항목들의 '암기단어' 텍스트를 그대로(또는 의미가 더 분명해지도록 맞춤법만 정돈하여) 유지해야 합니다. 임의로 전혀 무관한 엉뚱한 단어로 교체하지 마십시오.
2. **매칭설명 상세화 (수정)**: 사용자가 지정한 각각의 '암기단어'에 대응하는 '설명' 열의 내용을 지반공학적 거동 메커니즘, 역학적 원리, 설계 및 시공 제어 스펙을 명확하게 설명하는 수준으로 새롭고 정교하게 작성(수정)하십시오.
3. **두문자 추출**: 각 항목의 암기단어에서 **반드시 오직 한 글자(1글자)**만 두문자로 추출하여 표의 '두문자' 열과 상단의 '두문자' 필드를 채우십시오.
4. **순서 재배치**: 추출한 1글자 두문자들의 조합이 최대한 말이 되는 단어 지향적인 조합이나 재미있는 말장난이 되도록 행들의 순서(정렬)를 정밀하게 재배치하십시오.
5. **연상문장 창작**: 이 두문자들이 직관적으로 녹아들어가며 암기를 돕는 아주 짧고 기발한 한 줄 연상문장을 새로 생성하십시오.

대상 항목들 (사용자가 수정한 암기단어 정보):
${itemsStr}

반드시 다음 형식 포맷을 100% 준수하여 출력하십시오 (설명글이나 꼬리말은 절대 금지):
제목: ${ac.title}
두문자: [재조합된 1글자 두문자들의 연달아 구성된 조합]
연상문장: [외우기 쉬운 짧고 명료한 연상문장]

| 두문자 | 암기단어 | 설명 |
| :---: | :---: | :--- |
[정렬 및 매칭설명이 수정된 항목들을 마크다운 표로 작성]`;

      const res = await fetch(`${API_BASE}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          preferredModel: getStageModel('tutor'),
          history: [],
          message: query,
          image: null,
          acronymMode: true
        })
      });

      clearTimeout(timeoutId);

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '앞글자 재조합 실패');

      let aiText = data.text || '';
      
      let parsedTitle = ac.title;
      const titleMatch = aiText.match(/^제목:\s*([^\n]+)/m);
      if (titleMatch) {
        parsedTitle = titleMatch[1].trim();
        aiText = aiText.replace(/^제목:[^\n]*\n?/m, '');
      }

      const finalContent = aiText.trim();

      setFormulaAcronyms(prev => prev.map((item) => {
        if (item.id === acronymId) {
          return {
            ...item,
            title: parsedTitle,
            content: finalContent,
            isOptimizing: false
          };
        }
        return item;
      }));

      // Get fresh list with updated values for saving
      const updatedList = formulaAcronyms.map((item) => {
        if (item.id === acronymId) {
          return {
            ...item,
            title: parsedTitle,
            content: finalContent,
            isOptimizing: false
          };
        }
        return item;
      });
      await handleSaveFormulaAcronyms(updatedList, false);

      if (activeAnswerPopupData && activeAnswerPopupData.type === 'acronym' && activeAnswerPopupData.content.id === acronymId) {
        setActiveAnswerPopupData(prev => ({
          ...prev,
          title: parsedTitle,
          content: { ...prev.content, title: parsedTitle, content: finalContent, isOptimizing: false }
        }));
      }

      showNotification(`[${parsedTitle}] 앞글자 암기법이 최적의 조합으로 재구성되었습니다!`, 'success');
    } catch (err) {
      clearTimeout(timeoutId);
      console.error('Failed to optimize acronym:', err);
      const errMsg = err.name === 'AbortError' ? '요청 시간이 초과되었습니다 (45초 제한).' : err.message;
      showNotification(`재조합 실패: ${errMsg}`, 'error');
    } finally {
      // Ensure isOptimizing is ALWAYS set back to false
      setFormulaAcronyms(prev => prev.map((item) => {
        if (item.id === acronymId) {
          return { ...item, isOptimizing: false };
        }
        return item;
      }));

      if (activeAnswerPopupData && activeAnswerPopupData.type === 'acronym' && activeAnswerPopupData.content.id === acronymId) {
        setActiveAnswerPopupData(prev => ({
          ...prev,
          content: { ...prev.content, isOptimizing: false }
        }));
      }
    }
  };

  return {
    getAcronymRows,
    handleAddAcronymKeyword,
    handleAddAcronymRow,
    handleDeleteAcronymCard,
    handleDeleteAcronymRow,
    handleMoveAcronymRow,
    handleOptimizeAcronym,
    handleRecommendKeywordClick,
    handleRegenerateAcronym,
    handleUpdateAcronymRowCell,
    handleUpdateAcronymSentence
  };
}
