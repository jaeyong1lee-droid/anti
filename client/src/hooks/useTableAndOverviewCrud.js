import { healFormulaQuestionObject } from '../utils/latexUtils';
import { API_BASE } from '../utils/config';
import { parseHtmlTable, parseOverviewContent, rebuildTableHtml } from '../utils/tableParsers';
import { compressImage } from '../utils/imageUtils';
import { useEffect, useRef } from 'react';

export function useTableAndOverviewCrud({
  acronymConfirmTarget,
  chatHistory,
  formulaAcronyms,
  formulaChatHistory,
  formulaImages,
  formulaOverviews,
  formulaQuestions,
  formulaTables,
  getStageModel,
  latestFormulaQuestionsRef,
  realTimeChatHistory,
  setAcronymConfirmTarget,
  setExportAddedTarget,
  setFormulaAcronyms,
  setFormulaImages,
  setFormulaOverviews,
  setFormulaQuestions,
  setFormulaTables,
  setLoadingFormulaAcronyms,
  setLoadingFormulaImages,
  setLoadingFormulaOverviews,
  setLoadingFormulaTables,
  setTableConfirmTarget,
  setTableRegeneratingIds,
  showNotification,
  tableConfirmTarget
}) {
  const handleSaveFormulaQuestions = async (qs = formulaQuestions, showToast = true) => {
    try {
      const healedQs = Array.isArray(qs) ? qs.map(healFormulaQuestionObject) : qs;
      latestFormulaQuestionsRef.current = healedQs;
      setFormulaQuestions(healedQs);
      
      // Sync with database for cross-device support (AWAITED to avoid timing issues)
      const res = await fetch(`${API_BASE}/api/session/formula`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ formulaQuestions: healedQs })
      });

      if (!res.ok) {
        throw new Error('Database sync returned non-OK status');
      }

      if (showToast) {
        showNotification('필수공식 리스트가 성공적으로 저장되었습니다!', 'success');
      }
    } catch (err) {
      console.warn('필수공식 저장 실패:', err);
      if (showToast) {
        showNotification('서버 저장 실패: 저장에 실패했습니다.', 'error');
      }
    }
  };

  const loadFormulaTables = async () => {
    setLoadingFormulaTables(true);
    let loadedData = null;

    try {
      const res = await fetch(`${API_BASE}/api/session/tables?t=${Date.now()}`);
      if (res.ok) {
        const body = await res.json();
        if (body && body.data && Array.isArray(body.data.formulaTables)) {
          loadedData = body.data.formulaTables;
          console.log('[Sync] Loaded formula tables from database.');
        }
      }
    } catch (err) {
      console.warn('[Sync] Database formula tables loading failed:', err);
    }

    if (!loadedData) {
      loadedData = [];
    }

    setFormulaTables(loadedData);

    setLoadingFormulaTables(false);
    return loadedData;
  };

  const handleSaveFormulaTables = async (tables = formulaTables, showToast = true) => {
    try {
      setFormulaTables(tables);
      
      const res = await fetch(`${API_BASE}/api/session/tables`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ formulaTables: tables })
      });

      if (!res.ok) {
        throw new Error('Database sync returned non-OK status');
      }

      if (showToast) {
        showNotification('필수암기 표 리스트가 저장되었습니다!', 'success');
      }
    } catch (err) {
      console.warn('필수암기 표 저장 실패:', err);
      if (showToast) {
        showNotification('서버 저장 실패: 저장에 실패했습니다.', 'error');
      }
    }
  };

  const handleAddRow = (tableId, parsed) => {
    const emptyRow = Array(parsed.headers.length).fill('');
    const updatedRows = [...parsed.rows, emptyRow];
    const newHtml = rebuildTableHtml(parsed.headers, updatedRows);
    const updatedTables = formulaTables.map(item => item.id === tableId ? { ...item, html: newHtml, content: newHtml, comparison: newHtml } : item);
    setFormulaTables(updatedTables);
    handleSaveFormulaTables(updatedTables, false);
    showNotification('새 행이 추가되었습니다.', 'success');
  };

  const handleAddColumn = (tableId, parsed) => {
    const updatedHeaders = [...parsed.headers, '새 열'];
    const updatedRows = parsed.rows.map(row => [...row, '']);
    const newHtml = rebuildTableHtml(updatedHeaders, updatedRows);
    const updatedTables = formulaTables.map(item => item.id === tableId ? { ...item, html: newHtml, content: newHtml, comparison: newHtml } : item);
    setFormulaTables(updatedTables);
    handleSaveFormulaTables(updatedTables, false);
    showNotification('새 열이 추가되었습니다.', 'success');
  };

  const handleMoveRow = (tableId, rIdx, direction) => {
    const table = formulaTables.find(item => item.id === tableId);
    if (!table) return;
    const parsed = parseHtmlTable(table.html);
    const rows = [...parsed.rows];
    if (direction === 'up' && rIdx > 0) {
      const temp = rows[rIdx];
      rows[rIdx] = rows[rIdx - 1];
      rows[rIdx - 1] = temp;
    } else if (direction === 'down' && rIdx < rows.length - 1) {
      const temp = rows[rIdx];
      rows[rIdx] = rows[rIdx + 1];
      rows[rIdx + 1] = temp;
    } else {
      return;
    }
    const newHtml = rebuildTableHtml(parsed.headers, rows);
    const updatedTables = formulaTables.map(item => item.id === tableId ? { ...item, html: newHtml } : item);
    setFormulaTables(updatedTables);
    handleSaveFormulaTables(updatedTables, false);
    showNotification('행 순서가 변경되었습니다.', 'success');
  };

  const handleMoveColumn = (tableId, colIdx, direction) => {
    const table = formulaTables.find(item => item.id === tableId);
    if (!table) return;
    const parsed = parseHtmlTable(table.html);
    const headers = [...parsed.headers];
    const rows = parsed.rows.map(row => [...row]);
    
    let targetIdx = colIdx;
    if (direction === 'left' && colIdx > 1) {
      targetIdx = colIdx - 1;
    } else if (direction === 'right' && colIdx < headers.length - 1) {
      targetIdx = colIdx + 1;
    } else {
      return;
    }

    const tempHeader = headers[colIdx];
    headers[colIdx] = headers[targetIdx];
    headers[targetIdx] = tempHeader;

    rows.forEach(row => {
      const tempCell = row[colIdx];
      row[colIdx] = row[targetIdx];
      row[targetIdx] = tempCell;
    });

    const newHtml = rebuildTableHtml(headers, rows);
    const updatedTables = formulaTables.map(item => item.id === tableId ? { ...item, html: newHtml } : item);
    setFormulaTables(updatedTables);
    handleSaveFormulaTables(updatedTables, false);
    showNotification('열 순서가 변경되었습니다.', 'success');
  };

  const handleDeleteColumn = (tableId, colIdx) => {
    const table = formulaTables.find(item => item.id === tableId);
    if (!table) return;
    const parsed = parseHtmlTable(table.html);
    const headers = [...parsed.headers];
    if (headers.length <= 2) {
      showNotification('최소 1개의 열(헤더 제외)은 유지되어야 합니다.', 'warning');
      return;
    }
    headers.splice(colIdx, 1);
    const rows = parsed.rows.map(row => {
      const newRow = [...row];
      newRow.splice(colIdx, 1);
      return newRow;
    });

    const newHtml = rebuildTableHtml(headers, rows);
    const updatedTables = formulaTables.map(item => item.id === tableId ? { ...item, html: newHtml } : item);
    setFormulaTables(updatedTables);
    handleSaveFormulaTables(updatedTables, false);
    showNotification('열이 삭제되었습니다.', 'success');
  };

  const handleRegenerateTable = async (tableId) => {
    const table = formulaTables.find(item => item.id === tableId);
    if (!table) return;

    const parsed = parseHtmlTable(table.html);
    const title = table.title || '새 비교표';
    const headers = parsed.headers;
    const rowHeaders = parsed.rows.map(row => row[0] || '');

    setTableRegeneratingIds(prev => ({ ...prev, [tableId]: true }));
    showNotification('AI가 표 내용을 분석 및 재작성하고 있습니다. 잠시만 기다려 주세요...', 'info');

    try {
      const res = await fetch(`${API_BASE}/api/table/regenerate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, headers, rowHeaders })
      });

      if (!res.ok) {
        const errorData = await res.json();
        throw new Error(errorData.error || '서버 오류가 발생했습니다.');
      }

      const data = await res.json();
      if (data.success && Array.isArray(data.rows)) {
        const markdown = data.markdown || null;
        const newHtml = rebuildTableHtml(headers, data.rows);
        const updatedTables = formulaTables.map(item => item.id === tableId ? { ...item, html: newHtml, markdown: markdown } : item);
        setFormulaTables(updatedTables);
        
        // Save to DB (UI refreshes automatically)
        await handleSaveFormulaTables(updatedTables, false);
        showNotification('표 내용이 성공적으로 재작성되었습니다!', 'success');
      } else {
        throw new Error('응답 형식 분석에 실패했습니다.');
      }
    } catch (err) {
      console.error('Table regeneration failed:', err);
      showNotification(`표 재작성 실패: ${err.message}`, 'error');
    } finally {
      setTableRegeneratingIds(prev => ({ ...prev, [tableId]: false }));
    }
  };

  const loadFormulaAcronyms = async () => {
    setLoadingFormulaAcronyms(true);
    let loadedData = null;

    try {
      const res = await fetch(`${API_BASE}/api/session/acronyms?t=${Date.now()}`);
      if (res.ok) {
        const body = await res.json();
        if (body && body.data && Array.isArray(body.data.formulaAcronyms)) {
          loadedData = body.data.formulaAcronyms.map(item => ({ ...item, isOptimizing: false }));
          console.log('[Sync] Loaded formula acronyms from database. Count:', loadedData.length);
        }
      }
    } catch (err) {
      console.warn('[Sync] Database formula acronyms loading failed:', err);
    }

    if (!loadedData) {
      loadedData = [];
    }

    setFormulaAcronyms(loadedData);

    setLoadingFormulaAcronyms(false);
    return loadedData;
  };

  const handleSaveFormulaAcronyms = async (acronyms = formulaAcronyms, showToast = true) => {
    try {
      const sanitizedAcronyms = acronyms.map(({ isOptimizing, ...rest }) => rest);
      setFormulaAcronyms(acronyms);
      
      const res = await fetch(`${API_BASE}/api/session/acronyms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ formulaAcronyms: sanitizedAcronyms })
      });

      if (!res.ok) {
        throw new Error('Database sync returned non-OK status');
      }

      if (showToast) {
        showNotification('필수암기 앞글자 리스트가 저장되었습니다!', 'success');
      }
    } catch (err) {
      console.warn('필수암기 앞글자 저장 실패:', err);
      if (showToast) {
        showNotification('서버 저장 실패: 저장에 실패했습니다.', 'error');
      }
    }
  };

  const loadFormulaOverviews = async () => {
    setLoadingFormulaOverviews(true);
    let loadedData = null;

    try {
      const res = await fetch(`${API_BASE}/api/session/overviews?t=${Date.now()}`);
      if (res.ok) {
        const body = await res.json();
        if (body && body.data && Array.isArray(body.data.formulaOverviews)) {
          loadedData = body.data.formulaOverviews;
          console.log('[Sync] Loaded formula overviews from database.');
        }
      }
    } catch (err) {
      console.warn('[Sync] Database formula overviews loading failed:', err);
    }

    if (!loadedData) {
      loadedData = [];
    }

    setFormulaOverviews(loadedData);

    setLoadingFormulaOverviews(false);
    return loadedData;
  };

  const handleRefreshOverview = async (ov) => {
    setFormulaOverviews(prev => prev.map(item => item.id === ov.id ? { ...item, isLoading: true } : item));
    
    try {
      const res = await fetch(`${API_BASE}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          preferredModel: getStageModel('tutor'),
          history: [],
          message: ov.title,
          image: null,
          overviewMode: true
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '개요 생성 실패');

      const aiText = (data.text || '').trim();

      setFormulaOverviews(prev => {
        const updated = prev.map(item => {
          if (item.id === ov.id) {
            return {
              ...item,
              content: aiText,
              isLoading: false,
              createdAt: new Date().toISOString()
            };
          }
          return item;
        });
        handleSaveFormulaOverviews(updated, false);
        return updated;
      });

      showNotification(`[${ov.title}] 개요가 재생성되었습니다!`, 'success');
    } catch (err) {
      console.error('Failed to regenerate overview:', err);
      setFormulaOverviews(prev => prev.map(item => item.id === ov.id ? { ...item, isLoading: false } : item));
      showNotification(`재생성 실패: ${err.message}`, 'error');
    }
  };

  const handleSaveFormulaOverviews = async (overviews = formulaOverviews, showToast = true) => {
    try {
      setFormulaOverviews(overviews);
      
      const res = await fetch(`${API_BASE}/api/session/overviews`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ formulaOverviews: overviews })
      });
      if (res.ok) {
        if (showToast) {
          showNotification('필수암기 개요 리스트가 저장되었습니다!', 'success');
        }
      }
    } catch (err) {
      console.warn('필수암기 개요 저장 실패:', err);
      if (showToast) {
        showNotification('서버 저장 실패: 저장에 실패했습니다.', 'error');
      }
    }
  };


const loadFormulaImages = async () => {
    setLoadingFormulaImages(true);
    let loadedData = null;

    try {
      const res = await fetch(`${API_BASE}/api/session/images?t=${Date.now()}`);
      if (res.ok) {
        const body = await res.json();
        if (body && body.data && Array.isArray(body.data.formulaImages) && body.data.formulaImages.length > 0) {
          loadedData = body.data.formulaImages;
          console.log(`[Sync] Loaded ${loadedData.length} formula images from database.`);
        }
      }
    } catch (err) {
      console.warn('[Sync] Database formula images loading failed:', err);
    }

    if (!loadedData) {
      loadedData = [];
    }

    setFormulaImages(loadedData);
    // No local caching of database images

    setLoadingFormulaImages(false);
    return loadedData;
  };

  const handleSaveFormulaImages = async (images = formulaImages, showToast = true) => {
    try {
      // 압축된 이미지 배열 생성 (413 Payload Too Large 방지)
      const compressedImages = [];
      for (const imgObj of images) {
        let newObj = { ...imgObj };
        
        // 단일 이미지 압축
        if (newObj.base64Image && typeof newObj.base64Image === 'string' && newObj.base64Image.startsWith('data:image')) {
          newObj.base64Image = await compressImage(newObj.base64Image, 1200, 1200, 0.7);
        }
        
        // 다중 이미지 배열 압축
        if (newObj.base64Images && Array.isArray(newObj.base64Images)) {
          newObj.base64Images = await Promise.all(
            newObj.base64Images.map(async (img) => {
              if (typeof img === 'string' && img.startsWith('data:image')) {
                return await compressImage(img, 1200, 1200, 0.7);
              }
              return img;
            })
          );
        }
        compressedImages.push(newObj);
      }

      setFormulaImages(compressedImages);
      // No local caching of database images
      
      const res = await fetch(`${API_BASE}/api/session/images`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ formulaImages: compressedImages })
      });
      if (res.ok) {
        if (showToast) {
          showNotification('필수암기 그림 리스트가 저장되었습니다!', 'success');
        }
      }
    } catch (err) {
      console.warn('필수암기 그림 저장 실패:', err);
      if (showToast) {
        showNotification('서버 저장 실패: 저장에 실패했습니다.', 'error');
      }
    }
  };

  const latestChatHistoryRef = useRef([]);
  latestChatHistoryRef.current = (formulaChatHistory && formulaChatHistory.length > 0)
    ? formulaChatHistory
    : ((realTimeChatHistory && realTimeChatHistory.length > 0) ? realTimeChatHistory : chatHistory);

  useEffect(() => {
    window.__handleTableConfirmRequest = (html, title) => {
      setTableConfirmTarget({ html, title, isLoading: true });
      
      const activeChatHistory = latestChatHistoryRef.current || [];
      
      fetch('/api/table/suggest-title-and-refine', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tableHtml: html,
          chatHistory: activeChatHistory.map(h => ({ role: h.role, text: h.text }))
        })
      })
      .then(res => res.json())
      .then(data => {
        setTableConfirmTarget({
          html: data.html || html,
          title: data.title || title,
          isLoading: false
        });
      })
      .catch(err => {
        console.warn('AI table refinement error:', err);
        setTableConfirmTarget({ html, title, isLoading: false });
      });
    };
    window.__handleAcronymConfirmRequest = (title, content) => {
      setAcronymConfirmTarget({ title, content });
    };
    window.__handleGlobalRowDelete = (param1, param2, param3) => {
      let rowTitle = '';
      let precedingTitle = '';
      let originalTableMd = '';

      if (param1 && typeof param1 === 'object' && param1.getAttribute) {
        const btn = param1;
        rowTitle = (btn.getAttribute('data-row-title') || '').replace(/__DOLLAR_TEMP__/g, '$').trim();
        precedingTitle = (btn.getAttribute('data-preceding-title') || '').replace(/__DOLLAR_TEMP__/g, '$').trim();
        originalTableMd = (btn.getAttribute('data-entire-table') || '').replace(/__DOLLAR_TEMP__/g, '$').trim();
      } else {
        rowTitle = (param1 || '').replace(/__DOLLAR_TEMP__/g, '$').trim();
        precedingTitle = (param2 || '').replace(/__DOLLAR_TEMP__/g, '$').trim();
        const rawTableMd = (param3 || '').replace(/__DOLLAR_TEMP__/g, '$');
        originalTableMd = rawTableMd.replace(/\\n/g, '\n').trim();
      }

      if (!rowTitle) return;
      if (!window.confirm(`'${rowTitle}' 행을 비교표에서 삭제하시겠습니까?`)) return;

      const lines = originalTableMd.split('\n').map(l => l.trim()).filter(Boolean);
      if (lines.length < 2) return;

      const separatorIdx = lines.findIndex(l => l.includes('|') && l.includes('-') && /^[|:\s\-]+$/.test(l));
      if (separatorIdx === -1) return;

      const parseRowCells = (rowText) => {
        let cells = rowText.split('|').map(c => c.trim());
        while (cells.length > 0 && cells[0] === '') cells.shift();
        while (cells.length > 0 && cells[cells.length - 1] === '') cells.pop();
        return cells;
      };

      const headers = parseRowCells(lines[0]);
      const dataLines = lines.slice(separatorIdx + 1);
      const rows = dataLines.map(line => parseRowCells(line));

      const updatedRows = rows.filter(r => (r[0] || '').trim() !== rowTitle);
      const newCompTableMd = '| ' + headers.join(' | ') + ' |<br>| ' + headers.map(() => '---').join(' | ') + ' |<br>' + updatedRows.map(r => '| ' + r.join(' | ') + ' |').join('<br>');

      setFormulaOverviews(prevOverviews => {
        let found = false;
        const updated = prevOverviews.map(ov => {
          const contentStr = ov.content || '';
          const parsed = parseOverviewContent(contentStr);
          if (!parsed.comparison) return ov;

          const normalizeTable = (tableStr) => {
            if (!tableStr) return '';
            return tableStr
              .replace(/<br\s*\/?>/gi, '\n')
              .replace(/\|[ \t]*\|/g, '\n|')
              .split('\n')
              .map(l => l.trim())
              .filter(Boolean)
              .join('\n');
          };

          const normalizedComparison = normalizeTable(parsed.comparison);
          const normalizedTarget = normalizeTable(originalTableMd);

          if (normalizedComparison.includes(normalizedTarget) || normalizedTarget.includes(normalizedComparison)) {
            let updatedContent = contentStr;
            let replaced = false;

            const lines = contentStr.split('\n');
            const compIdx = lines.findIndex(line => line.trim().match(/^\|\s*(비교표|비교|장단점)\s*\|/i));

            if (compIdx !== -1) {
              const line = lines[compIdx].trim();
              const match = line.match(/^(\|\s*(비교표|비교|장단점)\s*\|)(.*)\|$/i);
              if (match) {
                lines[compIdx] = `${match[1]} ${newCompTableMd.trim()} |`;
                updatedContent = lines.join('\n');
                replaced = true;
              }
            }

            if (!replaced) {
              const match = contentStr.match(/^([\s\S]*\|\s*(비교표|비교|장단점)\s*\|)(.*?)(?=\s*\|\s*(공학적 의미\/한계성|공학적 의미 및 한계성|의미\/한계성|직관적의미|직관적)\s*\||$)/i);
              if (match) {
                let nestedPart = match[3].trim();
                if (nestedPart.endsWith('|')) {
                  nestedPart = nestedPart.slice(0, -1).trim();
                }
                updatedContent = contentStr.replace(nestedPart, newCompTableMd.trim());
                replaced = true;
              }
            }

            if (replaced) {
              found = true;
              return {
                ...ov,
                content: updatedContent
              };
            }
          }
          return ov;
        });

        if (found) {
          handleSaveFormulaOverviews(updated, false);
          showNotification('행이 성공적으로 삭제되었습니다.', 'info');
        } else {
          showNotification('행이 임시로 화면에서 삭제되었습니다. (데이터베이스 영구 저장은 [개요] 탭에서 가능합니다.)', 'warning');
        }
        return updated;
      });
    };
    return () => {
      delete window.__handleTableConfirmRequest;
      delete window.__handleAcronymConfirmRequest;
      delete window.__handleGlobalRowDelete;
    };
  }, []);

  const handleConfirmTableExport = () => {
    if (!tableConfirmTarget) return;
    const finalTitle = tableConfirmTarget.title.trim() || '새 비교표';
    const newTable = {
      id: 'table-' + Date.now(),
      title: finalTitle,
      html: tableConfirmTarget.html,
      comparison: tableConfirmTarget.markdown || null,
      createdAt: new Date().toISOString()
    };
    const updated = [newTable, ...formulaTables];
    handleSaveFormulaTables(updated, false);
    setTableConfirmTarget(null);
    setExportAddedTarget({ type: 'table', title: finalTitle });
  };

  const handleConfirmAcronymExport = () => {
    if (!acronymConfirmTarget) return;
    const finalTitle = acronymConfirmTarget.title.trim() || '새 앞글자 암기법';
    const newAcronym = {
      id: 'acronym-' + Date.now(),
      title: finalTitle,
      content: acronymConfirmTarget.content,
      createdAt: new Date().toISOString()
    };
    const updated = [newAcronym, ...formulaAcronyms];
    handleSaveFormulaAcronyms(updated, false);
    setAcronymConfirmTarget(null);
    setExportAddedTarget({ type: 'acronym', title: finalTitle });
  };

  return {
    handleAddColumn,
    handleAddRow,
    handleConfirmAcronymExport,
    handleConfirmTableExport,
    handleDeleteColumn,
    handleMoveColumn,
    handleMoveRow,
    handleRefreshOverview,
    handleRegenerateTable,
    handleSaveFormulaAcronyms,
    handleSaveFormulaImages,
    handleSaveFormulaOverviews,
    handleSaveFormulaQuestions,
    handleSaveFormulaTables,
    loadFormulaAcronyms,
    loadFormulaImages,
    loadFormulaOverviews,
    loadFormulaTables
  };
}
