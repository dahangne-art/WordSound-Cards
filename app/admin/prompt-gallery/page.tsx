"use client"

import { useEffect, useMemo, useState } from "react"
import Image from "next/image"
import {
  Archive,
  ArrowDown,
  ArrowUp,
  Edit3,
  Images,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Star,
} from "lucide-react"
import { toast } from "sonner"

import { PaginationControls } from "@/components/pagination-controls"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Textarea } from "@/components/ui/textarea"
import { ApiError, apiFetch } from "@/lib/api-client"
import { formatDateTime } from "@/lib/format"
import type { PaginationMeta } from "@/types/pagination"
import type {
  AdminPromptGalleryItemPayload,
  PromptGalleryCategoryGroup,
  PromptGalleryCategoryPayload,
  PromptGalleryItemPayload,
  PromptGalleryStatus,
} from "@/types/prompt-gallery"

const PAGE_SIZE = 20

type GalleryFormState = {
  id?: string
  title: string
  slug: string
  description: string
  prompt: string
  translatedPrompt: string
  model: string
  source: string
  sourceExternalId: string
  authorName: string
  authorLink: string
  sourceLink: string
  license: string
  language: string
  imageUrlsText: string
  categoryIds: string[]
  featured: boolean
  needReferenceImages: boolean
  status: PromptGalleryStatus
  sortOrder: number
}

type CategoryFormState = {
  id?: string
  title: string
  slug: string
  groupKey: PromptGalleryCategoryGroup | "tag"
  sortOrder: number
  status: "active" | "inactive"
}

function emptyForm(): GalleryFormState {
  return {
    title: "",
    slug: "",
    description: "",
    prompt: "",
    translatedPrompt: "",
    model: "gpt-image-2",
    source: "manual",
    sourceExternalId: "",
    authorName: "",
    authorLink: "",
    sourceLink: "",
    license: "",
    language: "zh",
    imageUrlsText: "",
    categoryIds: [],
    featured: false,
    needReferenceImages: false,
    status: "draft",
    sortOrder: 0,
  }
}

function toForm(item: AdminPromptGalleryItemPayload): GalleryFormState {
  return {
    id: item.id,
    title: item.title,
    slug: item.slug,
    description: item.description ?? "",
    prompt: item.prompt,
    translatedPrompt: item.translatedPrompt ?? "",
    model: item.model,
    source: item.source,
    sourceExternalId: item.sourceExternalId ?? "",
    authorName: item.authorName ?? "",
    authorLink: item.authorLink ?? "",
    sourceLink: item.sourceLink ?? "",
    license: item.license ?? "",
    language: item.language,
    imageUrlsText: item.images
      .map((image) => image.localImageUrl || image.imageUrl)
      .filter(Boolean)
      .join("\n"),
    categoryIds: item.categoryIds,
    featured: item.featured,
    needReferenceImages: item.needReferenceImages,
    status: (item.status as PromptGalleryStatus) ?? "draft",
    sortOrder: item.sortOrder,
  }
}

function getStatusLabel(status?: string) {
  if (status === "published") return "已发布"
  if (status === "archived") return "已归档"
  return "草稿"
}

function getStatusBadgeVariant(status?: string) {
  if (status === "published") return "default"
  if (status === "archived") return "outline"
  return "secondary"
}

function getImageUrls(text: string) {
  return Array.from(
    new Set(
      text
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean),
    ),
  )
}

function emptyCategoryForm(
  groupKey: PromptGalleryCategoryGroup | "tag" = "tag",
): CategoryFormState {
  return {
    title: "",
    slug: "",
    groupKey,
    sortOrder: 0,
    status: "active",
  }
}

function toCategoryForm(category: PromptGalleryCategoryPayload): CategoryFormState {
  return {
    id: category.id,
    title: category.title,
    slug: category.slug,
    groupKey: (category.groupKey as PromptGalleryCategoryGroup | "tag") || "tag",
    sortOrder: category.sortOrder ?? 0,
    status: category.status === "inactive" ? "inactive" : "active",
  }
}

function getCategoryGroupLabel(groupKey: string) {
  if (groupKey === "use_case") return "用途"
  if (groupKey === "style") return "风格"
  if (groupKey === "subject") return "主体"
  if (groupKey === "tag") return "标签"
  return groupKey
}

function buildMutationPayload(form: GalleryFormState) {
  return {
    slug: form.slug.trim() || undefined,
    title: form.title.trim(),
    description: form.description.trim() || null,
    prompt: form.prompt.trim(),
    translatedPrompt: form.translatedPrompt.trim() || null,
    model: form.model.trim() || "gpt-image-2",
    source: form.source.trim() || "manual",
    sourceExternalId: form.sourceExternalId.trim() || null,
    authorName: form.authorName.trim() || null,
    authorLink: form.authorLink.trim() || null,
    sourceLink: form.sourceLink.trim() || null,
    license: form.license.trim() || null,
    language: form.language.trim() || "zh",
    imageUrls: getImageUrls(form.imageUrlsText),
    categoryIds: form.categoryIds,
    featured: form.featured,
    needReferenceImages: form.needReferenceImages,
    status: form.status,
    sortOrder: Number.isFinite(form.sortOrder) ? form.sortOrder : 0,
  }
}

function parseBooleanFilter(value: string) {
  if (value === "featured") return "true"
  if (value === "normal") return "false"
  return ""
}

export default function AdminPromptGalleryPage() {
  const [items, setItems] = useState<PromptGalleryItemPayload[]>([])
  const [categories, setCategories] = useState<PromptGalleryCategoryPayload[]>([])
  const [pagination, setPagination] = useState<PaginationMeta | null>(null)
  const [page, setPage] = useState(1)
  const [query, setQuery] = useState("")
  const [model, setModel] = useState("")
  const [source, setSource] = useState("")
  const [status, setStatus] = useState<PromptGalleryStatus | "all">("all")
  const [featuredFilter, setFeaturedFilter] = useState("all")
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [formOpen, setFormOpen] = useState(false)
  const [form, setForm] = useState<GalleryFormState>(() => emptyForm())
  const [categoryFormOpen, setCategoryFormOpen] = useState(false)
  const [categoryForm, setCategoryForm] = useState<CategoryFormState>(() =>
    emptyCategoryForm(),
  )
  const [imageUploading, setImageUploading] = useState(false)
  const [imageTransfering, setImageTransfering] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const selectedCategoryTitles = useMemo(() => {
    return new Map(categories.map((category) => [category.id, category.title]))
  }, [categories])

  async function loadItems(nextPage = page) {
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams({
        page: String(nextPage),
        pageSize: String(PAGE_SIZE),
      })
      if (query.trim()) params.set("q", query.trim())
      if (model.trim()) params.set("model", model.trim())
      if (source.trim()) params.set("source", source.trim())
      if (status !== "all") params.set("status", status)
      const featuredValue = parseBooleanFilter(featuredFilter)
      if (featuredValue) params.set("featured", featuredValue)

      const data = await apiFetch<{
        items: PromptGalleryItemPayload[]
        pagination: PaginationMeta
      }>(`/api/admin/prompt-gallery?${params.toString()}`)

      if (data.items.length === 0 && nextPage > 1 && data.pagination.total > 0) {
        const previousPage = nextPage - 1
        setPage(previousPage)
        await loadItems(previousPage)
        return
      }

      setItems(data.items)
      setPagination(data.pagination)
      setPage(nextPage)
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "图库加载失败")
    } finally {
      setLoading(false)
    }
  }

  async function loadCategories() {
    try {
      const data = await apiFetch<{ categories: PromptGalleryCategoryPayload[] }>(
        "/api/admin/prompt-gallery/categories",
      )
      setCategories(data.categories)
    } catch {
      setCategories([])
    }
  }

  function openCreateForm() {
    setForm(emptyForm())
    setFormOpen(true)
  }

  function openCreateCategory(groupKey: PromptGalleryCategoryGroup | "tag" = "tag") {
    setCategoryForm(emptyCategoryForm(groupKey))
    setCategoryFormOpen(true)
  }

  function openEditCategory(category: PromptGalleryCategoryPayload) {
    setCategoryForm(toCategoryForm(category))
    setCategoryFormOpen(true)
  }

  async function openEditForm(item: PromptGalleryItemPayload) {
    setSaving(true)
    try {
      const data = await apiFetch<{ item: AdminPromptGalleryItemPayload }>(
        `/api/admin/prompt-gallery/${item.id}`,
      )
      setForm(toForm(data.item))
      setFormOpen(true)
    } catch (editError) {
      toast.error(editError instanceof Error ? editError.message : "详情加载失败")
    } finally {
      setSaving(false)
    }
  }

  async function saveForm() {
    if (!form.title.trim()) {
      toast.error("标题不能为空")
      return
    }
    if (!form.prompt.trim()) {
      toast.error("提示词不能为空")
      return
    }
    if (form.status === "published" && getImageUrls(form.imageUrlsText).length === 0) {
      toast.error("发布内容至少需要一张示例图")
      return
    }

    setSaving(true)
    try {
      const payload = buildMutationPayload(form)
      if (form.id) {
        await apiFetch<{ item: AdminPromptGalleryItemPayload }>(
          `/api/admin/prompt-gallery/${form.id}`,
          {
            method: "PUT",
            body: JSON.stringify(payload),
          },
        )
        toast.success("提示词已更新")
      } else {
        await apiFetch<{ item: AdminPromptGalleryItemPayload }>(
          "/api/admin/prompt-gallery",
          {
            method: "POST",
            body: JSON.stringify(payload),
          },
        )
        toast.success("提示词已创建")
      }
      setFormOpen(false)
      await loadItems(form.id ? page : 1)
    } catch (saveError) {
      toast.error(saveError instanceof Error ? saveError.message : "保存失败")
    } finally {
      setSaving(false)
    }
  }

  async function saveCategoryForm() {
    if (!categoryForm.title.trim()) {
      toast.error("分类名称不能为空")
      return
    }

    setSaving(true)
    try {
      const payload = {
        title: categoryForm.title.trim(),
        slug: categoryForm.slug.trim() || undefined,
        groupKey: categoryForm.groupKey,
        sortOrder: categoryForm.sortOrder,
        status: categoryForm.status,
      }
      if (categoryForm.id) {
        await apiFetch<{ category: PromptGalleryCategoryPayload }>(
          `/api/admin/prompt-gallery/categories/${categoryForm.id}`,
          {
            method: "PATCH",
            body: JSON.stringify(payload),
          },
        )
        toast.success("分类已更新")
      } else {
        await apiFetch<{ category: PromptGalleryCategoryPayload }>(
          "/api/admin/prompt-gallery/categories",
          {
            method: "POST",
            body: JSON.stringify(payload),
          },
        )
        toast.success("分类已创建")
      }
      setCategoryFormOpen(false)
      await loadCategories()
    } catch (saveError) {
      toast.error(saveError instanceof Error ? saveError.message : "分类保存失败")
    } finally {
      setSaving(false)
    }
  }

  async function uploadGalleryImage(file: File) {
    setImageUploading(true)
    try {
      const formData = new FormData()
      formData.set("file", file)
      if (form.id) formData.set("itemId", form.id)
      const data = await apiFetch<{ url: string }>(
        "/api/admin/prompt-gallery/images",
        {
          method: "POST",
          body: formData,
        },
      )
      setForm((current) => ({
        ...current,
        imageUrlsText: [...getImageUrls(current.imageUrlsText), data.url].join("\n"),
      }))
      toast.success("图片已上传")
    } catch (uploadError) {
      toast.error(uploadError instanceof Error ? uploadError.message : "图片上传失败")
    } finally {
      setImageUploading(false)
    }
  }

  async function transferImageUrls() {
    const urls = getImageUrls(form.imageUrlsText)
    if (!urls.length) {
      toast.error("请先填写图片 URL")
      return
    }

    setImageTransfering(true)
    try {
      const transferred: string[] = []
      for (const url of urls) {
        if (url.includes("/uploads/prompt-gallery/")) {
          transferred.push(url)
          continue
        }
        const data = await apiFetch<{ url: string }>(
          "/api/admin/prompt-gallery/images",
          {
            method: "POST",
            body: JSON.stringify({ imageUrl: url }),
          },
        )
        transferred.push(data.url)
      }
      setForm((current) => ({
        ...current,
        imageUrlsText: Array.from(new Set(transferred)).join("\n"),
      }))
      toast.success("图片已转存")
    } catch (transferError) {
      toast.error(
        transferError instanceof Error ? transferError.message : "图片转存失败",
      )
    } finally {
      setImageTransfering(false)
    }
  }

  async function quickUpdate(
    item: PromptGalleryItemPayload,
    patch: Partial<GalleryFormState>,
  ) {
    setSaving(true)
    try {
      await apiFetch<{ item: AdminPromptGalleryItemPayload }>(
        `/api/admin/prompt-gallery/${item.id}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            title: item.title,
            prompt: item.prompt ?? item.promptPreview,
            status: item.status ?? "draft",
            featured: item.featured,
            sortOrder: item.sortOrder,
            ...patch,
          }),
        },
      )
      await loadItems(page)
    } catch (updateError) {
      toast.error(updateError instanceof Error ? updateError.message : "更新失败")
    } finally {
      setSaving(false)
    }
  }

  async function adjustSort(item: PromptGalleryItemPayload, delta: number) {
    await quickUpdate(item, { sortOrder: item.sortOrder + delta })
  }

  async function archiveItem(item: PromptGalleryItemPayload) {
    if (!window.confirm(`确认归档「${item.title}」吗？归档后前台不可见。`)) return
    setSaving(true)
    try {
      await apiFetch(`/api/admin/prompt-gallery/${item.id}`, {
        method: "DELETE",
      })
      toast.success("已归档")
      await loadItems(page)
    } catch (archiveError) {
      toast.error(
        archiveError instanceof ApiError ? archiveError.message : "归档失败",
      )
    } finally {
      setSaving(false)
    }
  }

  useEffect(() => {
    void loadItems(1)
    void loadCategories()
  }, [])

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-serif text-3xl font-semibold tracking-tight">
            提示词图库
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            管理首页可学习、可套用的公开 prompt、示例图、分类和上下架状态。
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() => void loadItems(page)}
            disabled={loading}
          >
            <RefreshCw className={loading ? "h-4 w-4 animate-spin" : "h-4 w-4"} />
            刷新
          </Button>
          <Button onClick={openCreateForm}>
            <Plus className="h-4 w-4" />
            新增提示词
          </Button>
          <Button variant="outline" onClick={() => openCreateCategory("tag")}>
            <Plus className="h-4 w-4" />
            新增标签/分类
          </Button>
        </div>
      </div>

      <div className="grid gap-3 rounded-xl border border-border bg-card p-4 md:grid-cols-6">
        <div className="relative md:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索标题或 prompt"
            className="pl-9"
          />
        </div>
        <Input
          value={model}
          onChange={(event) => setModel(event.target.value)}
          placeholder="模型，如 gpt-image-2"
        />
        <Input
          value={source}
          onChange={(event) => setSource(event.target.value)}
          placeholder="来源"
        />
        <Select value={status} onValueChange={(value) => setStatus(value as typeof status)}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">全部状态</SelectItem>
            <SelectItem value="draft">草稿</SelectItem>
            <SelectItem value="published">已发布</SelectItem>
            <SelectItem value="archived">已归档</SelectItem>
          </SelectContent>
        </Select>
        <Select value={featuredFilter} onValueChange={setFeaturedFilter}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">全部精选</SelectItem>
            <SelectItem value="featured">仅精选</SelectItem>
            <SelectItem value="normal">非精选</SelectItem>
          </SelectContent>
        </Select>
        <div className="flex gap-2 md:col-span-6">
          <Button
            onClick={() => {
              setPage(1)
              void loadItems(1)
            }}
            disabled={loading}
          >
            筛选
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              setQuery("")
              setModel("")
              setSource("")
              setStatus("all")
              setFeaturedFilter("all")
              setPage(1)
              setTimeout(() => void loadItems(1), 0)
            }}
          >
            清空
          </Button>
        </div>
      </div>

      {error ? <div className="text-sm text-destructive">{error}</div> : null}
      {loading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          正在加载图库...
        </div>
      ) : null}

      <Tabs defaultValue="items" className="gap-4">
        <TabsList>
          <TabsTrigger value="items">图库内容</TabsTrigger>
          <TabsTrigger value="categories">分类标签</TabsTrigger>
        </TabsList>

        <TabsContent value="items">
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <Table className="min-w-[78rem]">
          <TableHeader>
            <TableRow>
              <TableHead className="w-28">预览</TableHead>
              <TableHead className="min-w-[18rem]">标题</TableHead>
              <TableHead>模型 / 来源</TableHead>
              <TableHead>分类</TableHead>
              <TableHead>状态</TableHead>
              <TableHead>精选</TableHead>
              <TableHead className="text-right">排序</TableHead>
              <TableHead>更新时间</TableHead>
              <TableHead className="sticky right-0 z-20 min-w-[14rem] bg-card text-right shadow-[-12px_0_16px_-16px_rgba(15,23,42,0.35)]">
                操作
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item) => {
              const cover = item.images[0]?.thumbnailUrl || item.images[0]?.displayUrl
              return (
                <TableRow key={item.id}>
                  <TableCell>
                    <div className="relative h-16 w-24 overflow-hidden rounded-md border border-border bg-secondary">
                      {cover ? (
                        <Image
                          src={cover}
                          alt={item.images[0]?.alt || item.title}
                          fill
                          unoptimized
                          className="object-cover"
                          sizes="96px"
                        />
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell className="whitespace-normal">
                    <div className="font-medium leading-6">{item.title}</div>
                    <div className="mt-0.5 break-all text-xs text-muted-foreground">
                      {item.slug}
                    </div>
                    <div className="mt-1 line-clamp-2 text-xs leading-5 text-muted-foreground">
                      {item.description || item.promptPreview}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="text-sm">{item.model}</div>
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      {item.source}
                    </div>
                  </TableCell>
                  <TableCell className="whitespace-normal">
                    <div className="flex max-w-xs flex-wrap gap-1">
                      {item.categories.length ? (
                        item.categories.slice(0, 4).map((category) => (
                          <Badge key={category.slug} variant="secondary">
                            {category.title}
                          </Badge>
                        ))
                      ) : (
                        <span className="text-xs text-muted-foreground">未分类</span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant={getStatusBadgeVariant(item.status)}>
                      {getStatusLabel(item.status)}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {item.featured ? (
                      <Badge className="gap-1 bg-amber-400 text-amber-950">
                        <Star className="h-3 w-3" />
                        精选
                      </Badge>
                    ) : (
                      <span className="text-xs text-muted-foreground">否</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    <div className="flex items-center justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label="上移排序"
                        disabled={saving}
                        onClick={() => void adjustSort(item, -10)}
                      >
                        <ArrowUp className="h-4 w-4" />
                      </Button>
                      <span className="min-w-10 text-center">{item.sortOrder}</span>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label="下移排序"
                        disabled={saving}
                        onClick={() => void adjustSort(item, 10)}
                      >
                        <ArrowDown className="h-4 w-4" />
                      </Button>
                    </div>
                  </TableCell>
                  <TableCell>{item.updatedAt ? formatDateTime(item.updatedAt) : "-"}</TableCell>
                  <TableCell className="sticky right-0 z-10 bg-card text-right shadow-[-12px_0_16px_-16px_rgba(15,23,42,0.35)]">
                    <div className="flex flex-wrap justify-end gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => void openEditForm(item)}
                        disabled={saving}
                      >
                        <Edit3 className="h-4 w-4" />
                        编辑
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          void quickUpdate(item, { featured: !item.featured })
                        }
                        disabled={saving}
                      >
                        <Star className="h-4 w-4" />
                        {item.featured ? "取消" : "精选"}
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => void archiveItem(item)}
                        disabled={saving || item.status === "archived"}
                      >
                        <Archive className="h-4 w-4" />
                        归档
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              )
            })}
            {!items.length && !loading ? (
              <TableRow>
                <TableCell colSpan={9} className="h-32 text-center text-muted-foreground">
                  暂无图库内容
                </TableCell>
              </TableRow>
            ) : null}
          </TableBody>
        </Table>
        {pagination ? (
          <PaginationControls
            pagination={pagination}
            disabled={loading}
            onPageChange={(nextPage) => {
              setPage(nextPage)
              void loadItems(nextPage)
            }}
          />
        ) : null}
      </div>
        </TabsContent>

        <TabsContent value="categories">
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <div className="flex flex-col gap-3 border-b border-border px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="text-sm font-medium">分类和标签</div>
                <div className="mt-0.5 text-xs text-muted-foreground">
                  用途、风格、主体和标签共用一套分类关系，前台筛选和后台编辑都会同步使用。
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => openCreateCategory("use_case")}>
                  新增用途
                </Button>
                <Button size="sm" variant="outline" onClick={() => openCreateCategory("style")}>
                  新增风格
                </Button>
                <Button size="sm" variant="outline" onClick={() => openCreateCategory("subject")}>
                  新增主体
                </Button>
                <Button size="sm" onClick={() => openCreateCategory("tag")}>
                  <Plus className="h-4 w-4" />
                  新增标签
                </Button>
              </div>
            </div>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>名称</TableHead>
                  <TableHead>Slug</TableHead>
                  <TableHead>分组</TableHead>
                  <TableHead className="text-right">排序</TableHead>
                  <TableHead>状态</TableHead>
                  <TableHead className="text-right">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {categories.map((category) => (
                  <TableRow key={category.id ?? category.slug}>
                    <TableCell className="font-medium">{category.title}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {category.slug}
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary">
                        {getCategoryGroupLabel(category.groupKey)}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {category.sortOrder ?? 0}
                    </TableCell>
                    <TableCell>
                      <Badge variant={category.status === "inactive" ? "outline" : "default"}>
                        {category.status === "inactive" ? "停用" : "启用"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => openEditCategory(category)}
                      >
                        <Edit3 className="h-4 w-4" />
                        编辑
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
                {!categories.length ? (
                  <TableRow>
                    <TableCell colSpan={6} className="h-28 text-center text-muted-foreground">
                      暂无分类标签
                    </TableCell>
                  </TableRow>
                ) : null}
              </TableBody>
            </Table>
          </div>
        </TabsContent>
      </Tabs>

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-5xl">
          <DialogHeader>
            <DialogTitle>{form.id ? "编辑提示词" : "新增提示词"}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-5">
            <div className="grid gap-3 md:grid-cols-2">
              <div className="space-y-1.5">
                <Label>标题</Label>
                <Input
                  value={form.title}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, title: event.target.value }))
                  }
                  placeholder="卡片标题"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Slug</Label>
                <Input
                  value={form.slug}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, slug: event.target.value }))
                  }
                  placeholder="留空自动生成"
                />
              </div>
              <div className="space-y-1.5">
                <Label>模型</Label>
                <Input
                  value={form.model}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, model: event.target.value }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label>来源</Label>
                <Input
                  value={form.source}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, source: event.target.value }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label>外部 ID</Label>
                <Input
                  value={form.sourceExternalId}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      sourceExternalId: event.target.value,
                    }))
                  }
                  placeholder="开源来源 ID，可空"
                />
              </div>
              <div className="space-y-1.5">
                <Label>语言</Label>
                <Input
                  value={form.language}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, language: event.target.value }))
                  }
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>描述</Label>
              <Textarea
                value={form.description}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    description: event.target.value,
                  }))
                }
                className="min-h-20"
              />
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Prompt</Label>
                <Textarea
                  value={form.prompt}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, prompt: event.target.value }))
                  }
                  className="min-h-56 font-mono text-xs leading-5"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Translated Prompt</Label>
                <Textarea
                  value={form.translatedPrompt}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      translatedPrompt: event.target.value,
                    }))
                  }
                  className="min-h-56 font-mono text-xs leading-5"
                />
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <div className="space-y-1.5">
                <Label>作者名</Label>
                <Input
                  value={form.authorName}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      authorName: event.target.value,
                    }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label>作者链接</Label>
                <Input
                  value={form.authorLink}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      authorLink: event.target.value,
                    }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label>来源链接</Label>
                <Input
                  value={form.sourceLink}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      sourceLink: event.target.value,
                    }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label>License</Label>
                <Input
                  value={form.license}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, license: event.target.value }))
                  }
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>图片 URL（一行一个）</Label>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={imageUploading}
                  onClick={() => {
                    document.getElementById("prompt-gallery-image-upload")?.click()
                  }}
                >
                  {imageUploading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Images className="h-4 w-4" />
                  )}
                  上传图片
                </Button>
                <input
                  id="prompt-gallery-image-upload"
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(event) => {
                    const file = event.target.files?.[0]
                    event.target.value = ""
                    if (file) void uploadGalleryImage(file)
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={imageTransfering || !form.imageUrlsText.trim()}
                  onClick={() => void transferImageUrls()}
                >
                  {imageTransfering ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <RefreshCw className="h-4 w-4" />
                  )}
                  转存到七牛
                </Button>
              </div>
              <Textarea
                value={form.imageUrlsText}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    imageUrlsText: event.target.value,
                  }))
                }
                className="min-h-28 font-mono text-xs leading-5"
              />
              {getImageUrls(form.imageUrlsText).length ? (
                <div className="grid gap-2 sm:grid-cols-3 md:grid-cols-4">
                  {getImageUrls(form.imageUrlsText).map((url) => (
                    <div
                      key={url}
                      className="relative aspect-[4/3] overflow-hidden rounded-lg border border-border bg-secondary"
                    >
                      <Image
                        src={url}
                        alt="图库图片预览"
                        fill
                        unoptimized
                        className="object-cover"
                        sizes="160px"
                      />
                    </div>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Label>分类 / 标签</Label>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => openCreateCategory("tag")}
                >
                  <Plus className="h-4 w-4" />
                  新增标签
                </Button>
              </div>
              <div className="grid max-h-40 gap-2 overflow-y-auto rounded-lg border border-border p-3 md:grid-cols-3">
                {categories.map((category) => (
                  <label
                    key={category.id ?? category.slug}
                    className="flex items-center gap-2 text-sm"
                  >
                    <Checkbox
                      checked={Boolean(
                        category.id && form.categoryIds.includes(category.id),
                      )}
                      onCheckedChange={(checked) => {
                        if (!category.id) return
                        setForm((current) => ({
                          ...current,
                          categoryIds: checked
                            ? Array.from(
                                new Set([...current.categoryIds, category.id!]),
                              )
                            : current.categoryIds.filter((id) => id !== category.id),
                        }))
                      }}
                    />
                    <span>{selectedCategoryTitles.get(category.id) ?? category.title}</span>
                    <span className="text-xs text-muted-foreground">
                      {getCategoryGroupLabel(category.groupKey)}
                    </span>
                  </label>
                ))}
                {!categories.length ? (
                  <span className="text-sm text-muted-foreground">暂无可选分类</span>
                ) : null}
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-5">
              <div className="space-y-1.5">
                <Label>状态</Label>
                <Select
                  value={form.status}
                  onValueChange={(value) =>
                    setForm((current) => ({
                      ...current,
                      status: value as PromptGalleryStatus,
                    }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="draft">草稿</SelectItem>
                    <SelectItem value="published">已发布</SelectItem>
                    <SelectItem value="archived">已归档</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>排序</Label>
                <Input
                  type="number"
                  value={form.sortOrder}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      sortOrder: Number(event.target.value),
                    }))
                  }
                />
              </div>
              <label className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm">
                <Switch
                  checked={form.featured}
                  onCheckedChange={(checked) =>
                    setForm((current) => ({ ...current, featured: checked }))
                  }
                />
                精选
              </label>
              <label className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm md:col-span-2">
                <Switch
                  checked={form.needReferenceImages}
                  onCheckedChange={(checked) =>
                    setForm((current) => ({
                      ...current,
                      needReferenceImages: checked,
                    }))
                  }
                />
                需要参考图
              </label>
            </div>

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setFormOpen(false)}>
                取消
              </Button>
              <Button onClick={() => void saveForm()} disabled={saving}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                保存
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={categoryFormOpen} onOpenChange={setCategoryFormOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {categoryForm.id ? "编辑分类/标签" : "新增分类/标签"}
            </DialogTitle>
          </DialogHeader>
          <div className="grid gap-4">
            <div className="space-y-1.5">
              <Label>名称</Label>
              <Input
                value={categoryForm.title}
                onChange={(event) =>
                  setCategoryForm((current) => ({
                    ...current,
                    title: event.target.value,
                  }))
                }
                placeholder="例如：电商主图、写实摄影、高转化"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Slug</Label>
              <Input
                value={categoryForm.slug}
                onChange={(event) =>
                  setCategoryForm((current) => ({
                    ...current,
                    slug: event.target.value,
                  }))
                }
                placeholder="留空自动生成"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label>分组</Label>
                <Select
                  value={categoryForm.groupKey}
                  onValueChange={(value) =>
                    setCategoryForm((current) => ({
                      ...current,
                      groupKey: value as PromptGalleryCategoryGroup | "tag",
                    }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="use_case">用途</SelectItem>
                    <SelectItem value="style">风格</SelectItem>
                    <SelectItem value="subject">主体</SelectItem>
                    <SelectItem value="tag">标签</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>排序</Label>
                <Input
                  type="number"
                  value={categoryForm.sortOrder}
                  onChange={(event) =>
                    setCategoryForm((current) => ({
                      ...current,
                      sortOrder: Number(event.target.value),
                    }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label>状态</Label>
                <Select
                  value={categoryForm.status}
                  onValueChange={(value) =>
                    setCategoryForm((current) => ({
                      ...current,
                      status: value as "active" | "inactive",
                    }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">启用</SelectItem>
                    <SelectItem value="inactive">停用</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                onClick={() => setCategoryFormOpen(false)}
              >
                取消
              </Button>
              <Button onClick={() => void saveCategoryForm()} disabled={saving}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                保存
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
