from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List, Dict, Tuple, Optional
import numpy as np
from enum import Enum

app = FastAPI(title="Warehouse Robot Route Optimizer API")

# CORS middleware for React frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Models
class Position(BaseModel):
    x: int
    y: int

class GridConfig(BaseModel):
    size: int = 8
    start: Position = Position(x=0, y=0)
    goal: Position = Position(x=7, y=7)
    obstacles: List[Position] = []
    congestion_zones: List[Position] = []
    
class OptimizationMethod(str, Enum):
    VALUE_ITERATION = "value_iteration"
    POLICY_ITERATION = "policy_iteration"
    
class OptimizationRequest(BaseModel):
    grid_config: GridConfig
    method: OptimizationMethod = OptimizationMethod.VALUE_ITERATION
    gamma: float = 0.9
    theta: float = 0.01
    max_iterations: int = 100

class StateValue(BaseModel):
    position: Position
    value: float
    policy: str

class OptimizationResult(BaseModel):
    values: List[StateValue]
    optimal_route: List[Position]
    iterations: int
    convergence_history: List[Dict[str, float]]
    method_used: str

# Core DP Algorithm
class WarehouseRouteOptimizer:
    def __init__(self, config: GridConfig, gamma: float = 0.9):
        self.size = config.size
        self.start = (config.start.x, config.start.y)
        self.goal = (config.goal.x, config.goal.y)
        self.obstacles = {(obs.x, obs.y) for obs in config.obstacles}
        self.congestion_zones = {(cz.x, cz.y) for cz in config.congestion_zones}
        self.gamma = gamma
        
        # Initialize value function
        self.values = np.zeros((self.size, self.size))
        self.policy = np.empty((self.size, self.size), dtype=object)
        
        # Action space: up, down, left, right
        self.actions = [
            (0, -1, '↑'),
            (0, 1, '↓'),
            (-1, 0, '←'),
            (1, 0, '→')
        ]
    
    def get_reward(self, state: Tuple[int, int]) -> float:
        """Calculate reward for being in a state"""
        if state == self.goal:
            return 100.0
        if state in self.obstacles:
            return -float('inf')
        if state in self.congestion_zones:
            return -5.0
        return -1.0
    
    def get_next_state(self, state: Tuple[int, int], action: Tuple[int, int, str]) -> Tuple[int, int]:
        """Get next state given current state and action"""
        x, y = state
        dx, dy, _ = action
        next_x, next_y = x + dx, y + dy
        
        # Check boundaries and obstacles
        if (0 <= next_x < self.size and 0 <= next_y < self.size 
            and (next_x, next_y) not in self.obstacles):
            return (next_x, next_y)
        
        # If invalid, stay in same state (with penalty)
        return state
    
    def bellman_backup(self, state: Tuple[int, int]) -> Tuple[float, str]:
        """
        Perform Bellman backup for a single state
        V(s) = max_a [R(s,a) + γ * V(s')]
        """
        if state == self.goal or state in self.obstacles:
            return self.values[state[1], state[0]], '★'
        
        max_value = -float('inf')
        best_action = '→'
        
        for action in self.actions:
            next_state = self.get_next_state(state, action)
            
            # For invalid moves (hitting wall/obstacle), apply penalty
            if next_state == state and action[2] != '★':
                reward = -10.0
            else:
                reward = self.get_reward(next_state)
            
            # Bellman equation: V(s) = R + γ * V(s')
            value = reward + self.gamma * self.values[next_state[1], next_state[0]]
            
            if value > max_value:
                max_value = value
                best_action = action[2]
        
        return max_value, best_action
    
    def value_iteration(self, theta: float = 0.01, max_iterations: int = 100):
        """
        Value Iteration Algorithm using Bellman Optimality Equation
        """
        convergence_history = []
        
        for iteration in range(max_iterations):
            delta = 0
            new_values = np.copy(self.values)
            
            # Sweep through all states
            for y in range(self.size):
                for x in range(self.size):
                    state = (x, y)
                    old_value = self.values[y, x]
                    
                    # Apply Bellman backup
                    new_value, best_action = self.bellman_backup(state)
                    new_values[y, x] = new_value
                    self.policy[y, x] = best_action
                    
                    # Track maximum change
                    delta = max(delta, abs(old_value - new_value))
            
            self.values = new_values
            convergence_history.append({
                'iteration': iteration + 1,
                'delta': float(delta)
            })
            
            # Check convergence
            if delta < theta:
                return iteration + 1, convergence_history
        
        return max_iterations, convergence_history
    
    def policy_iteration(self, theta: float = 0.01, max_iterations: int = 100):
        """
        Policy Iteration Algorithm
        """
        # Initialize random policy
        for y in range(self.size):
            for x in range(self.size):
                self.policy[y, x] = '→'
        
        convergence_history = []
        
        for iteration in range(max_iterations):
            # Policy Evaluation
            while True:
                delta = 0
                for y in range(self.size):
                    for x in range(self.size):
                        state = (x, y)
                        if state == self.goal or state in self.obstacles:
                            continue
                        
                        old_value = self.values[y, x]
                        
                        # Get action from current policy
                        action_symbol = self.policy[y, x]
                        action = next(a for a in self.actions if a[2] == action_symbol)
                        
                        next_state = self.get_next_state(state, action)
                        reward = self.get_reward(next_state) if next_state != state else -10.0
                        
                        self.values[y, x] = reward + self.gamma * self.values[next_state[1], next_state[0]]
                        delta = max(delta, abs(old_value - self.values[y, x]))
                
                if delta < theta:
                    break
            
            # Policy Improvement
            policy_stable = True
            for y in range(self.size):
                for x in range(self.size):
                    state = (x, y)
                    if state == self.goal or state in self.obstacles:
                        continue
                    
                    old_action = self.policy[y, x]
                    _, best_action = self.bellman_backup(state)
                    self.policy[y, x] = best_action
                    
                    if old_action != best_action:
                        policy_stable = False
            
            convergence_history.append({
                'iteration': iteration + 1,
                'stable': policy_stable
            })
            
            if policy_stable:
                return iteration + 1, convergence_history
        
        return max_iterations, convergence_history
    
    def extract_optimal_route(self) -> List[Position]:
        """Extract optimal route from start to goal using computed policy"""
        route = []
        current = self.start
        visited = set()
        
        while current != self.goal and len(route) < self.size * self.size:
            if current in visited:
                break
            
            visited.add(current)
            route.append(Position(x=current[0], y=current[1]))
            
            action_symbol = self.policy[current[1], current[0]]
            action = next((a for a in self.actions if a[2] == action_symbol), None)
            
            if action is None:
                break
            
            current = self.get_next_state(current, action)
        
        route.append(Position(x=self.goal[0], y=self.goal[1]))
        return route
    
    def get_results(self) -> List[StateValue]:
        """Format results for API response"""
        results = []
        for y in range(self.size):
            for x in range(self.size):
                results.append(StateValue(
                    position=Position(x=x, y=y),
                    value=float(self.values[y, x]),
                    policy=str(self.policy[y, x])
                ))
        return results

# API Endpoints
@app.get("/")
def root():
    return {
        "message": "Warehouse Robot Route Optimizer API",
        "endpoints": {
            "/optimize": "POST - Run optimization algorithm",
            "/health": "GET - Health check"
        }
    }

@app.get("/health")
def health_check():
    return {"status": "healthy"}

@app.post("/optimize", response_model=OptimizationResult)
def optimize_route(request: OptimizationRequest):
    """
    Run dynamic programming algorithm to find optimal warehouse route
    """
    try:
        optimizer = WarehouseRouteOptimizer(
            config=request.grid_config,
            gamma=request.gamma
        )
        
        # Run selected algorithm
        if request.method == OptimizationMethod.VALUE_ITERATION:
            iterations, convergence = optimizer.value_iteration(
                theta=request.theta,
                max_iterations=request.max_iterations
            )
        else:
            iterations, convergence = optimizer.policy_iteration(
                theta=request.theta,
                max_iterations=request.max_iterations
            )
        
        # Extract results
        values = optimizer.get_results()
        optimal_route = optimizer.extract_optimal_route()
        
        return OptimizationResult(
            values=values,
            optimal_route=optimal_route,
            iterations=iterations,
            convergence_history=convergence,
            method_used=request.method.value
        )
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/compare-methods")
def compare_methods(grid_config: GridConfig):
    """
    Compare Value Iteration vs Policy Iteration
    """
    results = {}
    
    for method in [OptimizationMethod.VALUE_ITERATION, OptimizationMethod.POLICY_ITERATION]:
        optimizer = WarehouseRouteOptimizer(grid_config)
        
        if method == OptimizationMethod.VALUE_ITERATION:
            iterations, convergence = optimizer.value_iteration()
        else:
            iterations, convergence = optimizer.policy_iteration()
        
        results[method.value] = {
            "iterations": iterations,
            "final_convergence": convergence[-1] if convergence else None
        }
    
    return results

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)