
import { useState, useCallback } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  addEdge,
} from '@xyflow/react';

import type { Node, Edge, Connection } from '@xyflow/react';

import '@xyflow/react/style.css';

const initialNodes: Node[] = [
  {
    id: '1',
    position: { x: 100, y: 100 },
    data: { label: 'Wertangebot' },
  },
  {
    id: '2',
    position: { x: 400, y: 100 },
    data: { label: 'Kunde' },
  },
];

const initialEdges: Edge[] = [];

function App() {
  const [nodes, setNodes] = useState<Node[]>(initialNodes);
  const [edges, setEdges] = useState<Edge[]>(initialEdges);

  const onConnect = useCallback(
    (connection: Connection) =>
      setEdges((currentEdges) =>
        addEdge(connection, currentEdges)
      ),
    []
  );

  return (
    <div style={{ width: '100vw', height: '100vh' }}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={(changes) =>
          setNodes((currentNodes) =>
            currentNodes.map((node) => {
              const change = changes.find(
                (item) => item.id === node.id
              );
              if (change?.type === 'position' && change.position) {
                return { ...node, position: change.position };
              }
              return node;
            })
          )
        }
        onConnect={onConnect}
        fitView
      >
        <Background />
        <Controls />
      </ReactFlow>
    </div>
  );
}

export default App;
