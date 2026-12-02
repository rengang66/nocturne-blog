用了三年扁平 store（Redux 风格），我越来越频繁地写这种代码：

```js
const [projectId, setProjectId] = useState(null);
useEffect(() => {
  if (!projectId) return setTask(null);
  setTask(null);                    // 先清空，否则会闪一下旧数据
  fetchTask(taskId).then(setTask);
}, [projectId, taskId]);
```

三行 `setX(null)` 是我对扁平状态结构的全部怨念：**层级关系存在我的脑子里，而不是数据结构里。**

## 换成树之后

把状态组织成和 UI 同构的树：

```js
const state = {
  projects: {
    p1: {
      id: 'p1',
      name: '个人博客',
      tasks: { t1: { id: 't1', title: '写种子数据' } },
    },
  },
  ui: { activeProject: 'p1' },
};
```

好处立刻出现了：删除一个项目时，需要清理的东西全在它的子树里。不需要满世界找 `tasks.filter(t => t.projectId !== id)`。

```js
function removeNode(state, id) {
  const { [id]: removed, ...rest } = state.projects;
  return { ...state, projects: rest, ui: resetSelection(state.ui, id) };
}
```

## 但树的代价是更新路径变长

扁平的 `tasks[t1].title = x` 只需要一层。树里同样的更新要点过每一级：

```js
function updateTask(state, projectId, taskId, patch) {
  const project = state.projects[projectId];
  if (!project) return state;
  return {
    ...state,
    projects: {
      ...state.projects,
      [projectId]: {
        ...project,
        tasks: { ...project.tasks, [taskId]: { ...project.tasks[taskId], ...patch } },
      },
    },
  };
}
```

这坨代码很丑，但它是**局部**的丑。你把它封装成一个 `updateIn(path, patch)` 之后，业务代码里再也看不到展开运算符海洋：

```js
const next = updateIn(state, ['projects', projectId, 'tasks', taskId], patch);
```

## 选择器必须按子树缓存

树结构最容易踩的性能坑：根引用一变，所有依赖 `state` 的组件全部重渲染。

解法是让选择器只订阅子树：

```js
const selectProject = (state, id) => state.projects[id];
```

只要 `projects.p2` 变了，`projects.p1` 的引用保持不变，订阅 p1 的组件就不会动。这就是归一化（normalization）的真正价值：**它让「没有变化的子树保持同一个引用」成为可能**。

## 什么时候不该用树

| 场景 | 结构 |
| --- | --- |
| 评论、消息流、日志 | 扁平数组更好，顺序是唯一关系 |
| 文件系统、大纲、图层 | 树，天然层级 |
| 表单 | 扁平，字段间无父子 |
| 画布元素 | 扁平 + 坐标，层级靠 z-index |

判断标准很简单：**父节点被删除时，子节点是否应该一起消失？** 是就用树，不是就扁平。

## 第 90 天的感受

那三行 `setX(null)` 确实消失了，取而代之的是一个 300 行的 `tree.js`。

公平地说，这是一个等价交换：**把散落在 40 个组件里的隐式依赖，换成一个文件里的显式工具**。我认为这笔买卖划算，因为层级关系现在可以被打印出来、被测试、被 diff。

> 数据结构的选择，本质上是在选择「把复杂度放在哪里」。放在类型里，还是放在你的记忆里。

我选择放在类型里。
