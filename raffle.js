/* =========================================================
   raffle.js —— 年会大屏抽奖系统脚本
   结构：数据定义 → 状态 → DOM 工具 → 渲染 → 抽奖流程 → 配置 → 结果 → 事件绑定
   交互：全部使用 addEventListener 绑定，不使用行内事件属性。
   ========================================================= */
(function () {
  'use strict';

  /* ------------------------- 1. 默认数据 ------------------------- */
  var DEFAULT_NAMES = [
    '陈子轩', '林雨桐', '周浩然', '吴思琪', '赵梓涵', '黄俊杰',
    '徐嘉怡', '朱天宇', '高梦瑶', '马文博', '何欣怡', '孙志强',
    '杨紫萱', '李晨曦', '郑一鸣', '谢雨欣', '韩明轩', '唐佳琪',
    '冯宇航', '宋婉清', '邓子豪', '曹晓彤', '彭博文', '蒋若曦'
  ];

  var PRIZE_DEFS = [
    { id: 'first', name: '一等奖', count: 1 },
    { id: 'second', name: '二等奖', count: 2 },
    { id: 'third', name: '三等奖', count: 3 },
    { id: 'lucky', name: '幸运奖', count: 4 }
  ];

  /* ------------------------- 2. 状态 ------------------------- */
  var state = {
    members: [],
    prizes: [],
    excludeWinners: true,
    prizeIndex: 0,
    rolling: false,
    timer: null,
    highlightNames: [],
    cardElements: {},
    configOpen: false,
    resultOpen: false,
    toastTimer: null
  };

  /* ------------------------- 3. DOM 工具 ------------------------- */
  function $(id) {
    return document.getElementById(id);
  }

  var dom = {
    btnConfig: $('btnConfig'),
    btnResult: $('btnResult'),
    screen: document.querySelector('.screen'),
    screenPrize: $('screenPrize'),
    screenQuota: $('screenQuota'),
    screenName: $('screenName'),
    screenTip: $('screenTip'),
    wallCount: $('wallCount'),
    wall: $('wall'),
    prizeSelect: $('prizeSelect'),
    btnRoll: $('btnRoll'),
    configModal: $('configModal'),
    configTitle: $('configTitle'),
    configClose: $('configClose'),
    nameInput: $('nameInput'),
    nameCount: $('nameCount'),
    prizeCounts: $('prizeCounts'),
    excludeSwitch: $('excludeSwitch'),
    configError: $('configError'),
    configCancel: $('configCancel'),
    configSave: $('configSave'),
    resultModal: $('resultModal'),
    resultTitle: $('resultTitle'),
    resultClose: $('resultClose'),
    resultList: $('resultList'),
    resultDone: $('resultDone'),
    toast: $('toast')
  };

  /* ------------------------- 4. 通用工具 ------------------------- */
  function currentPrize() {
    return state.prizes[state.prizeIndex];
  }

  function winnerSet() {
    var set = {};
    state.prizes.forEach(function (prize) {
      prize.winners.forEach(function (name) {
        set[name] = true;
      });
    });
    return set;
  }

  function parseNames(text) {
    var seen = {};
    return text
      .split(/[\s,，、]+/)
      .filter(function (item) {
        return item.length > 0 && !seen[item] && (seen[item] = true);
      });
  }

  function randomNames(pool, count) {
    var copy = pool.slice();
    for (var i = copy.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy.slice(0, count);
  }

  /* 当前奖项还可抽取的名字（是否排除已中奖者由开关决定） */
  function eligibleNames() {
    if (state.excludeWinners) {
      var set = winnerSet();
      return state.members.filter(function (name) {
        return !set[name];
      });
    }
    return state.members.slice();
  }

  function remainingQuota() {
    var prize = currentPrize();
    return Math.max(0, prize.count - prize.winners.length);
  }

  /* ------------------------- 5. 渲染 ------------------------- */
  function renderWall() {
    dom.wall.innerHTML = '';
    state.cardElements = {};
    state.members.forEach(function (name, index) {
      var card = document.createElement('div');
      card.className = 'card';
      card.setAttribute('data-name', name);

      var avatar = document.createElement('div');
      avatar.className = 'avatar c' + (index % 8);
      avatar.textContent = name.charAt(0);

      var label = document.createElement('div');
      label.className = 'member-name';
      label.textContent = name;

      card.appendChild(avatar);
      card.appendChild(label);
      dom.wall.appendChild(card);
      state.cardElements[name] = card;
    });
    dom.wallCount.textContent = state.members.length + ' 人参与';
  }

  function refreshCardStates() {
    var set = winnerSet();
    state.members.forEach(function (name) {
      var card = state.cardElements[name];
      if (!card) {
        return;
      }
      card.classList.toggle('rolling', state.highlightNames.indexOf(name) !== -1);
      card.classList.toggle('win', !!set[name]);
    });
  }

  function renderPrizeSelect() {
    dom.prizeSelect.innerHTML = '';
    state.prizes.forEach(function (prize, index) {
      var option = document.createElement('option');
      option.value = String(index);
      option.textContent = prize.name + '（' + prize.count + '名）';
      dom.prizeSelect.appendChild(option);
    });
    dom.prizeSelect.value = String(state.prizeIndex);
  }

  function refreshScreenForCurrentPrize() {
    if (state.rolling) {
      return;
    }
    var prize = currentPrize();
    dom.screenPrize.textContent = prize.name;
    dom.screenQuota.textContent =
      '共 ' + prize.count + ' 个名额 · 已抽出 ' + prize.winners.length + ' 人';

    if (prize.winners.length > 0) {
      dom.screenName.textContent = prize.winners.join('、');
      dom.screen.classList.add('is-win');
      dom.screen.classList.remove('is-rolling');
      dom.screenTip.textContent = '已中奖名单，按空格键或点击按钮继续抽取';
    } else {
      dom.screenName.textContent = '等待开奖';
      dom.screen.classList.remove('is-win', 'is-rolling');
      dom.screenTip.textContent = '点击下方按钮开始抽奖，按空格键可开始 / 暂停';
    }
  }

  function updateControls() {
    var prize = currentPrize();
    var canRoll = eligibleNames().length > 0 && remainingQuota() > 0;

    dom.btnRoll.textContent = state.rolling ? '⏸ 暂停抽奖' : '🎉 开始抽奖';
    dom.btnRoll.classList.toggle('is-rolling', state.rolling);
    dom.btnRoll.disabled = !state.rolling && !canRoll;

    dom.prizeSelect.disabled = state.rolling;
    dom.btnConfig.disabled = state.rolling;
    dom.btnResult.disabled = state.rolling;

    if (!state.rolling) {
      dom.screenQuota.textContent =
        '共 ' + prize.count + ' 个名额 · 已抽出 ' + prize.winners.length + ' 人';
    }
  }

  /* ------------------------- 6. 抽奖流程 ------------------------- */
  function tick() {
    var pool = eligibleNames();
    if (pool.length === 0) {
      pauseRoll();
      return;
    }
    state.highlightNames = randomNames(pool, Math.min(3, pool.length));
    refreshCardStates();

    var shown = state.highlightNames[Math.floor(Math.random() * state.highlightNames.length)];
    dom.screenName.textContent = shown;
    dom.screen.classList.add('is-rolling');
    dom.screen.classList.remove('is-win');
  }

  function startRoll() {
    var prize = currentPrize();
    if (remainingQuota() <= 0) {
      showToast('「' + prize.name + '」名额已抽完，请切换奖项');
      return;
    }
    if (eligibleNames().length === 0) {
      showToast('已无可抽取的人员');
      return;
    }
    state.rolling = true;
    state.highlightNames = [];
    dom.screen.classList.add('is-rolling');
    dom.screen.classList.remove('is-win');
    dom.screenTip.textContent = '抽奖进行中，按空格键或点击按钮暂停';
    updateControls();
    tick();
    state.timer = setInterval(tick, 100);
  }

  function pauseRoll() {
    if (!state.rolling) {
      return;
    }
    clearInterval(state.timer);
    state.timer = null;
    state.rolling = false;
    state.highlightNames = [];

    var prize = currentPrize();
    var pool = eligibleNames();
    var need = Math.min(remainingQuota(), pool.length);

    if (need > 0) {
      var winners = randomNames(pool, need);
      winners.forEach(function (winner) {
        prize.winners.push(winner);
      });
      dom.screenName.textContent = winners.join('、');
      dom.screenTip.textContent =
        '本轮抽出 ' + winners.length + ' 人：' + winners.join('、');
    } else {
      dom.screenName.textContent = prize.winners.join('、') || '等待开奖';
      dom.screenTip.textContent = '当前奖项已无可抽取名额';
    }

    dom.screen.classList.remove('is-rolling');
    dom.screen.classList.toggle('is-win', prize.winners.length > 0);
    refreshCardStates();
    refreshPrizeSelectLabel();
    updateControls();
  }

  function toggleRoll() {
    if (state.configOpen || state.resultOpen) {
      return;
    }
    if (state.rolling) {
      pauseRoll();
    } else {
      startRoll();
    }
  }

  /* 名单/名额变化后，刷新下拉框里的“（N名）”文案 */
  function refreshPrizeSelectLabel() {
    Array.prototype.forEach.call(dom.prizeSelect.options, function (option, index) {
      var prize = state.prizes[index];
      option.textContent = prize.name + '（' + prize.count + '名）';
    });
    dom.prizeSelect.value = String(state.prizeIndex);
  }

  /* ------------------------- 7. 抽奖配置弹窗 ------------------------- */
  function buildCountInputs() {
    dom.prizeCounts.innerHTML = '';
    state.prizes.forEach(function (prize) {
      var row = document.createElement('div');
      row.className = 'count-row';

      var info = document.createElement('div');
      var name = document.createElement('span');
      name.className = 'count-name';
      name.textContent = prize.name;

      var meta = document.createElement('small');
      meta.className = 'count-meta';
      meta.textContent = '已抽出 ' + prize.winners.length + ' 人';

      var input = document.createElement('input');
      input.type = 'number';
      input.className = 'count-input';
      input.min = String(Math.max(1, prize.winners.length));
      input.max = '99';
      input.value = String(prize.count);
      input.setAttribute('data-prize-id', prize.id);
      input.addEventListener('input', function () {
        hideConfigError();
      });

      info.appendChild(name);
      info.appendChild(meta);
      row.appendChild(info);
      row.appendChild(input);
      dom.prizeCounts.appendChild(row);
    });
  }

  function updateNameCount() {
    dom.nameCount.textContent = '当前 ' + parseNames(dom.nameInput.value).length + ' 人';
  }

  function showConfigError(message) {
    dom.configError.textContent = message;
    dom.configError.classList.remove('hide');
  }

  function hideConfigError() {
    dom.configError.classList.add('hide');
    dom.configError.textContent = '';
  }

  function openConfig() {
    if (state.rolling) {
      return;
    }
    dom.nameInput.value = state.members.join('\n');
    dom.excludeSwitch.checked = state.excludeWinners;
    buildCountInputs();
    updateNameCount();
    hideConfigError();
    state.configOpen = true;
    dom.configModal.classList.remove('hide');
    dom.nameInput.focus();
    dom.nameInput.setSelectionRange(0, 0);
    dom.nameInput.scrollTop = 0;
  }

  function closeConfig() {
    state.configOpen = false;
    dom.configModal.classList.add('hide');
  }

  function saveConfig() {
    var names = parseNames(dom.nameInput.value);
    if (names.length === 0) {
      showConfigError('抽奖名单不能为空，请至少输入一个姓名。');
      return;
    }

    var inputs = dom.prizeCounts.querySelectorAll('.count-input');
    var nextCounts = {};
    for (var i = 0; i < inputs.length; i++) {
      var input = inputs[i];
      var id = input.getAttribute('data-prize-id');
      var value = parseInt(input.value, 10);
      if (!isFinite(value) || value < 1 || value > 99) {
        showConfigError('「' + input.parentNode.querySelector('.count-name').textContent +
          '」人数需为 1–99 之间的整数。');
        input.focus();
        return;
      }
      var prize = state.prizes.filter(function (item) {
        return item.id === id;
      })[0];
      if (prize && value < prize.winners.length) {
        showConfigError('「' + prize.name + '」已抽出 ' + prize.winners.length +
          ' 人，名额不能少于已中奖人数。');
        input.focus();
        return;
      }
      nextCounts[id] = value;
    }

    state.members = names;
    state.prizes.forEach(function (prize) {
      if (nextCounts.hasOwnProperty(prize.id)) {
        prize.count = nextCounts[prize.id];
      }
    });
    state.excludeWinners = dom.excludeSwitch.checked;

    renderWall();
    refreshCardStates();
    refreshPrizeSelectLabel();
    refreshScreenForCurrentPrize();
    updateControls();
    closeConfig();
    showToast('配置已保存');
  }

  /* ------------------------- 8. 抽奖结果弹窗 ------------------------- */
  function renderResults() {
    dom.resultList.innerHTML = '';
    state.prizes.forEach(function (prize) {
      var group = document.createElement('div');
      group.className = 'result-group';

      var head = document.createElement('div');
      head.className = 'result-group-head';

      var prizeName = document.createElement('span');
      prizeName.className = 'result-prize';
      prizeName.textContent = prize.name;

      var count = document.createElement('span');
      count.className = 'result-count';
      count.textContent = '共 ' + prize.count + ' 名 · 已抽出 ' + prize.winners.length + ' 人';

      head.appendChild(prizeName);
      head.appendChild(count);
      group.appendChild(head);

      if (prize.winners.length === 0) {
        var empty = document.createElement('div');
        empty.className = 'result-empty';
        empty.textContent = '暂未抽奖';
        group.appendChild(empty);
      } else {
        var chips = document.createElement('div');
        chips.className = 'result-winners';
        prize.winners.forEach(function (name) {
          var chip = document.createElement('button');
          chip.type = 'button';
          chip.className = 'winner-chip';
          chip.setAttribute('data-name', name);

          var text = document.createElement('span');
          text.textContent = name;

          var cross = document.createElement('span');
          cross.className = 'chip-x';
          cross.textContent = '×';

          chip.appendChild(text);
          chip.appendChild(cross);
          /* 闭包：点击时准确定位“这个奖项 + 这个名字” */
          chip.addEventListener('click', function () {
            removeWinner(prize.id, name);
          });
          chips.appendChild(chip);
        });
        group.appendChild(chips);
      }

      dom.resultList.appendChild(group);
    });
  }

  function openResults() {
    if (state.rolling) {
      return;
    }
    renderResults();
    state.resultOpen = true;
    dom.resultModal.classList.remove('hide');
  }

  function closeResults() {
    state.resultOpen = false;
    dom.resultModal.classList.add('hide');
  }

  function removeWinner(prizeId, name) {
    var prize = state.prizes.filter(function (item) {
      return item.id === prizeId;
    })[0];
    if (!prize) {
      return;
    }
    var index = prize.winners.indexOf(name);
    if (index === -1) {
      return;
    }
    prize.winners.splice(index, 1);

    refreshCardStates();
    renderResults();
    if (state.prizeIndex === state.prizes.indexOf(prize)) {
      refreshScreenForCurrentPrize();
    }
    updateControls();
    showToast('已移除中奖记录：' + name);
  }

  /* ------------------------- 9. 轻提示 ------------------------- */
  function showToast(message) {
    dom.toast.textContent = message;
    dom.toast.classList.remove('hide');
    window.clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(function () {
      dom.toast.classList.add('hide');
    }, 1800);
  }

  /* ------------------------- 10. 事件绑定 ------------------------- */
  function isTypingTarget(target) {
    if (!target) {
      return false;
    }
    var tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON' ||
      target.isContentEditable === true;
  }

  function handleKeydown(event) {
    if (event.code === 'Space' || event.key === ' ' || event.keyCode === 32) {
      if (isTypingTarget(event.target)) {
        return;
      }
      if (state.configOpen || state.resultOpen) {
        return;
      }
      event.preventDefault();
      toggleRoll();
      return;
    }
    if (event.key === 'Escape' || event.keyCode === 27) {
      if (state.configOpen) {
        closeConfig();
      } else if (state.resultOpen) {
        closeResults();
      }
    }
  }

  function bindEvents() {
    dom.btnConfig.addEventListener('click', openConfig);
    dom.btnResult.addEventListener('click', openResults);
    dom.btnRoll.addEventListener('click', toggleRoll);

    dom.prizeSelect.addEventListener('change', function () {
      if (state.rolling) {
        dom.prizeSelect.value = String(state.prizeIndex);
        return;
      }
      state.prizeIndex = parseInt(dom.prizeSelect.value, 10) || 0;
      dom.screen.classList.remove('is-rolling');
      refreshScreenForCurrentPrize();
      updateControls();
    });

    dom.configClose.addEventListener('click', closeConfig);
    dom.configCancel.addEventListener('click', closeConfig);
    dom.configSave.addEventListener('click', saveConfig);
    dom.configModal.addEventListener('click', function (event) {
      if (event.target === dom.configModal) {
        closeConfig();
      }
    });
    dom.nameInput.addEventListener('input', updateNameCount);

    dom.resultClose.addEventListener('click', closeResults);
    dom.resultDone.addEventListener('click', closeResults);
    dom.resultModal.addEventListener('click', function (event) {
      if (event.target === dom.resultModal) {
        closeResults();
      }
    });

    document.addEventListener('keydown', handleKeydown);
  }

  /* ------------------------- 11. 初始化 ------------------------- */
  function init() {
    state.members = DEFAULT_NAMES.slice();
    state.prizes = PRIZE_DEFS.map(function (def) {
      return { id: def.id, name: def.name, count: def.count, winners: [] };
    });

    renderWall();
    renderPrizeSelect();
    refreshScreenForCurrentPrize();
    refreshCardStates();
    updateControls();
    bindEvents();
  }

  init();
})();
