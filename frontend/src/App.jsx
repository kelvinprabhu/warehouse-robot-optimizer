import React, { useState, useEffect } from 'react';
import { Play, RefreshCw, Zap, Clock, TrendingUp } from 'lucide-react';

const WarehouseRouteOptimizer = () => {
  const [grid, setGrid] = useState([]);
  const [values, setValues] = useState({});
  const [policy, setPolicy] = useState({});
  const [iteration, setIteration] = useState(0);
  const [isRunning, setIsRunning] = useState(false);
  const [convergence, setConvergence] = useState([]);
  const [route, setRoute] = useState([]);
  const [method, setMethod] = useState('dp');

  const GRID_SIZE = 12;
  const GOAL = { x: 7, y: 7 };
  const OBSTACLES = [
    { x: 2, y: 2 }, { x: 2, y: 3 }, { x: 2, y: 4 },
    { x: 5, y: 1 }, { x: 5, y: 2 }, { x: 5, y: 3 },
    { x: 3, y: 5 }, { x: 4, y: 5 }, { x: 5, y: 5 }
  ];
  const CONGESTION_ZONES = [
    { x: 1, y: 1 }, { x: 1, y: 2 }, { x: 6, y: 4 }, { x: 6, y: 5 }
  ];

  const START = { x: 0, y: 0 };

  // Initialize grid
  useEffect(() => {
    initializeGrid();
  }, []);

  const initializeGrid = () => {
    const newGrid = [];
    const newValues = {};
    const newPolicy = {};

    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const key = `${x},${y}`;
        newGrid.push({ x, y });

        if (x === GOAL.x && y === GOAL.y) {
          newValues[key] = 0;
        } else {
          newValues[key] = 0;
        }

        newPolicy[key] = '→';
      }
    }

    setGrid(newGrid);
    setValues(newValues);
    setPolicy(newPolicy);
    setIteration(0);
    setConvergence([]);
    setRoute([]);
    setIsRunning(false);
  };

  const isObstacle = (x, y) => {
    return OBSTACLES.some(obs => obs.x === x && obs.y === y);
  };

  const isCongestion = (x, y) => {
    return CONGESTION_ZONES.some(cz => cz.x === x && cz.y === y);
  };

  const getReward = (x, y) => {
    if (x === GOAL.x && y === GOAL.y) return 100;
    if (isObstacle(x, y)) return -Infinity;
    if (isCongestion(x, y)) return -5;
    return -1;
  };

  const getNextStates = (x, y) => {
    const actions = [
      { dx: 0, dy: -1, symbol: '↑' },
      { dx: 0, dy: 1, symbol: '↓' },
      { dx: -1, dy: 0, symbol: '←' },
      { dx: 1, dy: 0, symbol: '→' }
    ];

    return actions.map(action => {
      const nx = x + action.dx;
      const ny = y + action.dy;

      if (nx < 0 || nx >= GRID_SIZE || ny < 0 || ny >= GRID_SIZE || isObstacle(nx, ny)) {
        return { x, y, symbol: action.symbol, reward: -10 };
      }

      return { x: nx, y: ny, symbol: action.symbol, reward: getReward(nx, ny) };
    });
  };

  const valueIteration = (currentValues, gamma = 0.9) => {
    const newValues = { ...currentValues };
    const newPolicy = {};
    let maxDelta = 0;

    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const key = `${x},${y}`;

        if ((x === GOAL.x && y === GOAL.y) || isObstacle(x, y)) {
          newPolicy[key] = '★';
          continue;
        }

        const nextStates = getNextStates(x, y);
        let maxValue = -Infinity;
        let bestAction = '→';

        nextStates.forEach(state => {
          const nextKey = `${state.x},${state.y}`;
          const value = state.reward + gamma * currentValues[nextKey];

          if (value > maxValue) {
            maxValue = value;
            bestAction = state.symbol;
          }
        });

        const delta = Math.abs(newValues[key] - maxValue);
        maxDelta = Math.max(maxDelta, delta);

        newValues[key] = maxValue;
        newPolicy[key] = bestAction;
      }
    }

    return { newValues, newPolicy, maxDelta };
  };

  const runValueIteration = async () => {
    setIsRunning(true);
    let currentValues = { ...values };
    let iter = 0;
    const convData = [];

    for (let i = 0; i < 50; i++) {
      const { newValues, newPolicy, maxDelta } = valueIteration(currentValues);
      currentValues = newValues;
      iter++;

      convData.push({ iteration: iter, delta: maxDelta });

      setValues(currentValues);
      setPolicy(newPolicy);
      setIteration(iter);
      setConvergence(convData);

      await new Promise(resolve => setTimeout(resolve, 100));

      if (maxDelta < 0.01) break;
    }

    // Extract optimal route
    const optimalRoute = extractRoute(newPolicy);
    setRoute(optimalRoute);
    setIsRunning(false);
  };

  const extractRoute = (policyMap) => {
    const path = [];
    let x = START.x;
    let y = START.y;
    const visited = new Set();

    while (!(x === GOAL.x && y === GOAL.y) && path.length < 100) {
      const key = `${x},${y}`;
      if (visited.has(key)) break;

      visited.add(key);
      path.push({ x, y });

      const action = policyMap[key];
      if (action === '↑') y--;
      else if (action === '↓') y++;
      else if (action === '←') x--;
      else if (action === '→') x++;
    }

    path.push({ x: GOAL.x, y: GOAL.y });
    return path;
  };

  const isOnRoute = (x, y) => {
    return route.some(pos => pos.x === x && pos.y === y);
  };

  const getCellColor = (x, y) => {
    if (x === START.x && y === START.y) return 'bg-green-500';
    if (x === GOAL.x && y === GOAL.y) return 'bg-blue-500';
    if (isObstacle(x, y)) return 'bg-gray-800';
    if (isCongestion(x, y)) return 'bg-yellow-600';
    if (isOnRoute(x, y)) return 'bg-purple-400';

    const key = `${x},${y}`;
    const value = values[key] || 0;
    const normalized = Math.max(0, Math.min(1, (value + 50) / 150));
    const intensity = Math.floor(normalized * 200 + 50);

    return `rgb(${255 - intensity}, ${255 - intensity}, 255)`;
  };

  return (
    <div className="container">
      <div className="header">
        <h1>
          <Zap size={32} style={{ display: 'inline', verticalAlign: 'middle', color: '#fbbf24' }} />
          {' '}Warehouse Robot Route Optimizer
        </h1>
        <p>Bellman Optimality Equation & Dynamic Programming Visualization</p>
      </div>

      <div className="controls">
        <button
          onClick={runValueIteration}
          disabled={isRunning}
          className="btn btn-primary"
        >
          <Play size={20} />
          Run Value Iteration
        </button>

        <button
          onClick={initializeGrid}
          disabled={isRunning}
          className="btn btn-secondary"
        >
          <RefreshCw size={20} />
          Reset
        </button>
      </div>

      <div className="main-content">
        <div className="grid-section">
          <div className="section-header">
            <Zap size={24} />
            <h2>Warehouse Grid</h2>
          </div>

          <div className="grid-container">
            {Array.from({ length: GRID_SIZE }).map((_, y) => (
              <div key={y} className="grid-row">
                {Array.from({ length: GRID_SIZE }).map((_, x) => {
                  const key = `${x},${y}`;
                  let cellClass = 'grid-cell cell-empty';

                  if (x === START.x && y === START.y) cellClass = 'grid-cell cell-start';
                  else if (x === GOAL.x && y === GOAL.y) cellClass = 'grid-cell cell-goal';
                  else if (isObstacle(x, y)) cellClass = 'grid-cell cell-obstacle';
                  else if (isCongestion(x, y)) cellClass = 'grid-cell cell-congestion';
                  else if (isOnRoute(x, y)) cellClass = 'grid-cell cell-route';

                  return (
                    <div key={key} className={cellClass}>
                      <span className="cell-policy">{policy[key]}</span>
                      <span className="cell-value">{values[key]?.toFixed(1)}</span>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>

          <div className="legend">
            <h3>Legend</h3>
            <div className="legend-item">
              <div className="legend-color" style={{ background: '#8b5cf6' }}></div>
              <span>Start</span>
            </div>
            <div className="legend-item">
              <div className="legend-color" style={{ background: '#10b981' }}></div>
              <span>Goal</span>
            </div>
            <div className="legend-item">
              <div className="legend-color" style={{ background: '#374151' }}></div>
              <span>Obstacle</span>
            </div>
            <div className="legend-item">
              <div className="legend-color" style={{ background: '#fbbf24' }}></div>
              <span>Congestion Zone</span>
            </div>
            <div className="legend-item">
              <div className="legend-color" style={{ background: '#3b82f6' }}></div>
              <span>Optimal Route</span>
            </div>
          </div>
        </div>

        <div className="stats-sidebar">
          <div className="stat-card">
            <div className="stat-label">
              <Clock size={16} style={{ display: 'inline', verticalAlign: 'middle' }} />
              {' '}Iterations
            </div>
            <div className="stat-value">{iteration}</div>
          </div>

          <div className="stat-card">
            <div className="stat-label">
              <TrendingUp size={16} style={{ display: 'inline', verticalAlign: 'middle' }} />
              {' '}Convergence
            </div>
            <div className="stat-value">
              {convergence.length > 0
                ? convergence[convergence.length - 1].delta.toFixed(4)
                : '0.0000'}
            </div>
          </div>

          <div className="stat-card">
            <div className="stat-label">
              <Zap size={16} style={{ display: 'inline', verticalAlign: 'middle' }} />
              {' '}Route Length
            </div>
            <div className="stat-value">{route.length} steps</div>
          </div>

          <div className="convergence-chart">
            <h3>
              <TrendingUp size={16} style={{ display: 'inline', verticalAlign: 'middle' }} />
              {' '}Convergence History
            </h3>
            <div className="chart-container">
              {convergence.slice(-20).map((data, i) => (
                <div
                  key={i}
                  className="chart-bar"
                  style={{ height: `${Math.min(100, data.delta * 10)}%` }}
                  title={`Iteration ${data.iteration}: ${data.delta.toFixed(4)}`}
                ></div>
              ))}
            </div>
          </div>

          <div style={{ marginTop: '1.5rem', padding: '1rem', background: '#f9fafb', borderRadius: '8px', fontSize: '0.875rem', color: '#1f2937' }}>
            <h3 style={{ fontWeight: '600', marginBottom: '0.5rem' }}>Bellman Equation</h3>
            <p style={{ marginBottom: '0.5rem' }}>
              <strong>V*(s) = max_a [R(s,a) + γV*(s')]</strong>
            </p>
            <p style={{ fontSize: '0.75rem', color: '#6b7280' }}>
              Goal: +100, Move: -1, Congestion: -5, Obstacle: -∞
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
export default WarehouseRouteOptimizer;