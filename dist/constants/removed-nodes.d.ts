export declare const REMOVED_NODES_SINCE = "3.0.0";
export interface RemovedNode {
    displayName: string;
    replacement: string;
}
export declare const REMOVED_NODES: Readonly<Record<string, RemovedNode>>;
export declare function getRemovedNode(nodeType: string): RemovedNode | undefined;
export declare function removedNodeMessage(nodeType: string, removed: RemovedNode): string;
//# sourceMappingURL=removed-nodes.d.ts.map