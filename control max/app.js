// app.js — Todo Bajo Control
// Versión Supabase
// - Conexión directa a Supabase
// - CRUD en tiempo real (o casi)
// - Sin File System Access API

(() => {
  'use strict';

  // ====== Configuración Supabase ======
  const SUPABASE_URL = 'https://lhvpnkognyijvmlkzchu.supabase.co';
  const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxodnBua29nbnlpanZtbGt6Y2h1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjQ1OTY2NDAsImV4cCI6MjA4MDE3MjY0MH0.VFN3xLJ689527N_Ir6AhqlGcqOv2bX5k-Gz2btTH61A';

  const supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

  // ====== Utilidades básicas ======
  const $ = (id) => document.getElementById(id);

  const searchInput = $('searchInput');
  const clearSearchBtn = $('clearSearch');
  const filterSelect = $('filterSelect');
  const connectionStatus = $('connectionStatus');

  const keyPointsInput = $('keyPoints');
  const activityInput = $('activity');
  const addBtn = $('addBtn');

  const tableBody = $('tableBody');
  const statsEl = $('stats');

  let rows = [];          // Cache local de datos
  let searchText = '';
  let filterState = 'all'; // all | pending | done

  // ====== Tags de Búsqueda ======
  const searchTagsContainer = $('searchTags');
  let searchTags = ['constante', 'hoy'];

  function loadTags() {
    const saved = localStorage.getItem('searchTags');
    if (saved) {
      searchTags = JSON.parse(saved);
    }
  }

  function saveTags() {
    localStorage.setItem('searchTags', JSON.stringify(searchTags));
  }

  function renderTags() {
    if (!searchTagsContainer) return;
    searchTagsContainer.innerHTML = '';

    searchTags.forEach(tag => {
      const btn = document.createElement('button');
      btn.className = 'tag-btn';
      btn.textContent = tag;
      btn.title = `Buscar "${tag}"`;
      btn.onclick = () => {
        searchInput.value = tag;
        searchText = tag;
        render();
      };
      searchTagsContainer.appendChild(btn);
    });

    // Botón de editar tags
    const editBtn = document.createElement('button');
    editBtn.className = 'tag-btn-edit';
    editBtn.innerHTML = '✏️';
    editBtn.title = 'Editar etiquetas (separadas por coma)';
    editBtn.onclick = () => {
      const current = searchTags.join(', ');
      const newTagsStr = prompt('Edita las etiquetas separadas por coma:', current);
      if (newTagsStr !== null) {
        searchTags = newTagsStr.split(',').map(t => t.trim()).filter(Boolean);
        saveTags();
        renderTags();
      }
    };
    searchTagsContainer.appendChild(editBtn);
  }

  // ====== Fecha/hora (formato dd/mm/yyyy HH:MM:SS, Lima) ======
  function formatDate(isoString) {
    if (!isoString) return '';
    const d = new Date(isoString);
    const fmtDate = d.toLocaleDateString('es-PE', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    });
    const fmtTime = d.toLocaleTimeString('es-PE', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    });
    return `${fmtDate} ${fmtTime}`;
  }

  function setStatus(msg, type = 'normal') {
    if (!connectionStatus) return;
    connectionStatus.textContent = msg;
    connectionStatus.className = 'status-indicator';
    if (type === 'connected') connectionStatus.classList.add('connected');
    if (type === 'error') connectionStatus.classList.add('error');
  }

  // ====== Supabase CRUD ======

  async function fetchActivities() {
    setStatus('Cargando...');
    const { data, error } = await supabase
      .from('activities')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Error fetching activities:', error);
      setStatus('Error de conexión', 'error');
      return;
    }

    rows = data || [];
    render();
    setStatus('Conectado', 'connected');

    // Inicializar tags
    loadTags();
    renderTags();
  }

  async function addActivity(key, activity) {
    setStatus('Guardando...');
    const { data, error } = await supabase
      .from('activities')
      .insert([
        {
          key_points: key,
          activity: activity,
          is_complete: false
        }
      ])
      .select();

    if (error) {
      console.error('Error adding activity:', error);
      setStatus('Error al guardar', 'error');
      return;
    }

    // Insertar en local y renderizar para feedback inmediato
    if (data && data[0]) {
      rows.unshift(data[0]);
      render();
      setStatus('Guardado', 'connected');
    }
  }

  async function updateActivity(id, updates) {
    setStatus('Actualizando...');

    // Optimistic update
    const idx = rows.findIndex(r => r.id === id);
    if (idx >= 0) {
      rows[idx] = { ...rows[idx], ...updates };

      // Si se actualizó la fecha (created_at), reordenar
      if (updates.created_at) {
        rows.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
      }

      render();
    }

    const { error } = await supabase
      .from('activities')
      .update(updates)
      .eq('id', id);

    if (error) {
      console.error('Error updating activity:', error);
      setStatus('Error al actualizar', 'error');
      // Revertir si es necesario, pero por simplicidad lo dejamos así por ahora
      return;
    }
    setStatus('Actualizado', 'connected');
  }

  async function deleteActivity(id) {
    if (!confirm('¿Eliminar esta actividad?')) return;

    setStatus('Eliminando...');

    // Optimistic delete
    rows = rows.filter(r => r.id !== id);
    render();

    const { error } = await supabase
      .from('activities')
      .delete()
      .eq('id', id);

    if (error) {
      console.error('Error deleting activity:', error);
      setStatus('Error al eliminar', 'error');
      return;
    }
    setStatus('Eliminado', 'connected');
  }

  // ====== Render ======
  function escHtml(s) {
    return (s ?? '').toString().replace(/[&<>"']/g, c => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[c]));
  }

  function getFilteredRows() {
    const t = searchText.trim().toLowerCase();
    let list = rows;

    if (t) {
      const tokens = t.split(/\s+/).filter(Boolean);
      list = list.filter(r => {
        const hay = `${formatDate(r.created_at)} ${r.key_points} ${r.activity}`.toLowerCase();
        return tokens.every(tok => hay.includes(tok));
      });
    }

    if (filterState === 'pending') {
      list = list.filter(r => !r.is_complete);
    } else if (filterState === 'done') {
      list = list.filter(r => r.is_complete);
    }

    return list;
  }

  function updateStats() {
    if (!statsEl) return;
    const total = rows.length;
    const pending = rows.filter(r => !r.is_complete).length;
    const done = total - pending;
    statsEl.textContent = `${total} actividades · ${pending} pendientes · ${done} completadas`;
  }

  function render() {
    const list = getFilteredRows();
    tableBody.innerHTML = list.map((r, idx) => {
      // Usamos el ID real de la base de datos o un índice visual
      // Para visualización, el usuario prefiere ver un número secuencial inverso o similar, 
      // pero con paginación/filtrado es complejo. Usaremos el índice de la lista filtrada + 1.
      const rowNum = list.length - idx;

      const fullDate = formatDate(r.created_at);
      const [fechaDia, fechaHora] = fullDate.split(' ');
      const doneClass = r.is_complete ? 'row-done' : '';

      return `
        <tr data-id="${r.id}" class="${doneClass}">
          <td>${rowNum}</td>
          <td class="fecha-cell">
            <div>${escHtml(fechaDia || '')}</div>
            <div class="fecha-hora">${escHtml(fechaHora || '')}</div>
          </td>
          <td class="editable" data-field="key_points" contenteditable="true">
            ${escHtml(r.key_points)}
          </td>
          <td class="editable" data-field="activity" contenteditable="true">
            ${escHtml(r.activity)}
          </td>
          <td class="state-cell">
            <label class="switch">
              <input type="checkbox" class="status-toggle" ${r.is_complete ? 'checked' : ''}>
              <span class="slider"></span>
            </label>
          </td>
          <td>
            <button class="btn-delete">Eliminar</button>
          </td>
        </tr>
      `;
    }).join('');

    updateStats();
  }

  // ====== Eventos UI ======

  function handleAdd() {
    const key = keyPointsInput.value.trim();
    const act = activityInput.value.trim();
    if (!key && !act) return;

    addActivity(key, act);

    keyPointsInput.value = '';
    activityInput.value = '';
    keyPointsInput.focus();
  }

  addBtn.addEventListener('click', handleAdd);

  keyPointsInput.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleAdd();
    }
  });

  activityInput.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleAdd();
    }
  });

  searchInput.addEventListener('input', e => {
    searchText = e.target.value || '';
    render();
  });

  clearSearchBtn.addEventListener('click', () => {
    searchText = '';
    searchInput.value = '';
    render();
  });

  filterSelect.addEventListener('change', e => {
    filterState = e.target.value || 'all';
    render();
  });

  // Tabla: delegación de eventos
  tableBody.addEventListener('click', e => {
    const tr = e.target.closest('tr');
    if (!tr) return;
    const id = Number(tr.dataset.id); // Supabase ID es bigint, pero JS Number aguanta hasta 2^53. 
    // Si los IDs son muy grandes, mejor usar String. Supabase devuelve IDs numéricos por defecto para identity.

    if (e.target.classList.contains('btn-delete')) {
      deleteActivity(id);
    }
  });

  tableBody.addEventListener('change', e => {
    const tr = e.target.closest('tr');
    if (!tr) return;
    const id = Number(tr.dataset.id);

    if (e.target.classList.contains('status-toggle')) {
      updateActivity(id, { is_complete: e.target.checked });
    }
  });

  // Guardar edición de celdas (blur)
  tableBody.addEventListener('blur', e => {
    const cell = e.target;
    if (!cell.classList.contains('editable')) return;
    const tr = cell.closest('tr');
    if (!tr) return;
    const id = Number(tr.dataset.id);
    const field = cell.dataset.field;
    const value = cell.textContent.trim();

    // Solo actualizar si cambió
    const row = rows.find(r => r.id === id);
    if (row && row[field] !== value) {
      // Actualizar campo Y fecha
      updateActivity(id, {
        [field]: value,
        created_at: new Date().toISOString()
      });
    }
  }, true);

  tableBody.addEventListener('keydown', e => {
    const cell = e.target;
    if (!cell.classList.contains('editable')) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      cell.blur();
    }
  });

  // ====== Init ======
  fetchActivities();

})();
