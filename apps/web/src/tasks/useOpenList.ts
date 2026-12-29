import { TASK_LISTS, type TaskList } from '@lifemaxxxing/core'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { useCallback, useState } from 'react'

/** One of the four lists, or the id of a project. */
export type OpenList = TaskList | (string & {})

export const isTaskList = (list: OpenList): list is TaskList => (TASK_LISTS as readonly string[]).includes(list)

/** The list that is open. It stands in the address, so back, forward and reload work. */
export function useOpenList(): [list: OpenList, open: (list: OpenList) => void] {
  const search = useSearch({ from: '/tasks', shouldThrow: false })
  // While this page fades away, the address already belongs to the next one.
  const [shown, setShown] = useState(search)
  if (search && search !== shown) setShown(search)

  const navigate = useNavigate()
  const open = useCallback((list: OpenList) => void navigate({ to: '/tasks', search: list === 'inbox' ? {} : { list } }), [navigate])
  return [shown?.list ?? 'inbox', open]
}
